// The source transfer's wiring (step 2.79, P9 §1.3, F-3): the plan (planSourceTransfer,
// packages/core) carried out in one league of a local PGlite database through the
// product's normal commands, acting as one account of the league, with the context made
// as the league-making tool makes its own (step 2.125: the league, the account, a request
// id of the tool's). Each command is its own transaction. The league is never published.
//
// Twice-safe, never by name (T-608, replacing T-604): every row it makes (season,
// division, team, person, roster place, game) gets an id worked out from the league's id
// and the source row's own id (sourceTransferId, sourceGameId), given to the command
// through its internal `fixedId` (no website form sends one). A later run finds each row
// by that id, so an admin's renames are kept and nothing is made twice, and two people of
// one name stay two people. A run cut off at any point resumes: games already in the
// schedule draft are taken as made, then published and scored. It refuses a league that
// holds a team, division or person it did not make, or a season of its own with anything
// in it (T-608); an empty league, or one only this transfer filled, is accepted. A dry run
// makes the same lookups and changes nothing. Every write's transaction checks first that
// the league is still unpublished.
//
// Each season it brings over is left ready to show (S-226, T-823): once its results are in,
// a season with no rules saved is given the league's starting rules (its current season's,
// else the platform's starting set), which works its standings out again, and a season
// still hidden that nobody has shown or hidden yet is opened, running: the export's current
// one also the league's current season, every other one a past season left running. It
// never finishes a season: finishing cannot be undone, so it stays the admin's (S-226). So
// publishing the league shows its history with no other step. A season whose state anyone
// has changed (its log holds a state change, T-824), the admin's hiding included, keeps
// what they chose on a re-run.
//
// Where it runs: a PGlite (a database folder on this computer, and the tests), or an opened
// hosted target (step 2.258): the tables' owner's session for the reads outside any league's
// fence, the app's own login for every command, exactly as the web app would. The caller
// (scripts/transfer-source-export.mjs) opens and guards the target; nothing here reads a
// setting or an address.
import type { PGlite } from '@electric-sql/pglite';
import {
  addDraftGame,
  addDraftRound,
  addHistoryToRoster,
  awardWeekWords,
  bringTransferredAwards,
  bringOldSitePlays,
  oldSitePlayPeople,
  bringTransferredSponsors,
  createDivision,
  createPerson,
  createSeason,
  createTeam,
  eventHandlers,
  getScheduleDraft,
  moveDraftGame,
  keepForfeitOldScore,
  keepSourceTransferRecord,
  leftBehindRecord,
  type LeftBehind,
  keepRuledForfeit,
  keepRuledForfeitAdjustments,
  ruledForfeitReason,
  type ForfeitNumbers,
  markDayNotRecorded,
  markPlayoffRound,
  setBracket,
  planSourceTransfer,
  publishSchedule,
  readSeasonRules,
  recordForfeit,
  setLeagueTexts,
  saveSitePages,
  publishSitePages,
  publishStartingPagesOf,
  type StartingPagesPublish,
  placeStartingPages,
  startingPages,
  parsePagesDocumentOf,
  type StartingPageOutcome,
  type SiteTextOutcome,
  setBoxScore,
  setSeasonRules,
  sourceGameId,
  sourceBracket,
  type PlannedSourceGame,
  sourcePlayoffReason,
  sourceRoundLabel,
  sourceStatisticsNamed,
  sourceSeasonStatistics,
  sourceStatisticsSet,
  sourceTransferId,
  statisticsKept,
  systemClock,
  type Clock,
  type CommandContext,
  type CommandDeps,
  type ContentTx,
  type OldSitePlaysTx,
  type ImportsTx,
  type GamesTx,
  type LeaguesTx,
  type PeopleTx,
  type SchedulingTx,
  type SourceData,
  type SourceTransferCounts,
  type SourceTransferDone,
  type SourceTransferPlan,
  type SourceTransferRefusal,
  type SourceTransferRowKind,
  type StandingsTx,
  type TeamsTx,
  type TransactionRunner,
  updateSeason,
} from '@srleagues/core';
import { commandTransaction } from '../db/command-transaction.ts';
import { settingUpTransaction } from './setting-up-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { pgliteDriver, type SqlSession } from '../migrations/index.ts';
import type { LeagueScope } from '../db/transaction-scope.ts';
import {
  accessStore,
  activityLogStore,
  contentStore,
  oldSitePlaysStore,
  importsStore,
  divisionsStore,
  gamesStore,
  jobsStore,
  leaguesStore,
  peopleStore,
  schedulingStore,
  scoringSessionsStore,
  standingsStore,
  teamsStore,
} from '../stores/index.ts';

type Tx = LeaguesTx &
  SchedulingTx &
  GamesTx &
  StandingsTx &
  TeamsTx &
  PeopleTx &
  ContentTx &
  OldSitePlaysTx &
  ImportsTx;

/** A hosted database, opened (openLeagueMakingTarget): the transfer closes neither part. */
export type SourceTransferTarget = {
  /** Reads outside any league's fence: the tables' owner on a hosted database. */
  readonly login: SqlSession;
  /** The commands' database: each command in its own fenced transaction. */
  readonly db: DatabaseHandle;
};

/** Where the transfer (and the totals check) runs: a PGlite, or a hosted target. */
export type SourceTransferWhere =
  | { readonly pglite: PGlite; readonly on?: undefined }
  | { readonly on: SourceTransferTarget; readonly pglite?: undefined };

/**
 * The statistics the league's transferred seasons show together (step 2.275, fix 1, H1):
 * a season with rules saved shows its own kept list; one not there yet, or with none saved,
 * the list the transfer gives it (sourceSeasonStatistics). The plan's "not shown" notes, on
 * the transfer, a re-run and the totals check alike, read this, so a column one season
 * shows is never reported as not shown. With no seasons in the export: `fallback`.
 */
export async function transferredStatisticsShown(
  session: SqlSession,
  leagueId: string,
  data: SourceData,
  starting: {
    readonly rules: ReturnType<typeof readSeasonRules>['rules'];
    readonly fallback: readonly string[];
  },
): Promise<readonly string[]> {
  if (data.seasons.length === 0) return starting.fallback;
  const shown = new Set<string>();
  for (const season of data.seasons) {
    const id = await sourceTransferId(leagueId, 'season', season.id);
    const row = (
      await session.query<{ stat_keys: string[]; rules: unknown }>(
        'select stat_keys, rules from seasons where league_id = $1 and id = $2 and deleted_at is null',
        [leagueId, id],
      )
    ).rows[0];
    const kept = (): readonly string[] => {
      if (row !== undefined && readSeasonRules(row.rules).saved) {
        return statisticsKept(row.stat_keys, row.rules);
      }
      const given = sourceSeasonStatistics(starting.rules.statistics, data, {
        sourceId: season.id,
      });
      return statisticsKept(given.named, { ...starting.rules, statistics: given.set });
    };
    for (const key of kept()) shown.add(key);
  }
  return [...shown];
}

/** The reads' session of either place. */
export const sessionOf = (where: SourceTransferWhere): SqlSession =>
  where.pglite !== undefined ? pgliteDriver(where.pglite) : where.on.login;

export type SourceTransferOptions = SourceTransferWhere & SourceTransferWork;

export type SourceTransferWork = {
  /** The league's short name: a league made by `npm run league:make`, still unpublished. */
  readonly league: string;
  /** The email of the league's account the transfer acts as (its owner or an admin). */
  readonly actorEmail: string;
  /** What the export reader gave (readSourceExport's data). */
  readonly data: SourceData;
  /** The reader's optional tables the transfer does not bring. */
  readonly waiting?: readonly { readonly table: string; readonly rows: number }[];
  /** True: look and say, change nothing. */
  readonly dryRun: boolean;
  /**
   * What the reader kept and counted (step 2.288): a run that writes keeps it, with the
   * plan's left-behind text keys, as this transfer's record.
   */
  readonly leftBehind?: LeftBehind;
  /** The export's name, kept on the record. */
  readonly exportName?: string;
  /**
   * How a game the old site scored and then ruled a forfeit counts (S-300): as the old site
   * counted (the default), or not counted. A re-run with the other answer is refused.
   */
  readonly forfeitNumbers?: ForfeitNumbers;
  readonly clock?: Clock;
  /**
   * Called once a season's games are in its schedule draft, before it is published: where a
   * test cuts the run off, or publishes the league part-way (M1 of the review).
   */
  readonly afterScheduleDraft?: (seasonSourceId: string) => Promise<void>;
};

export type SourceTransferProblem =
  | 'league-not-found'
  | 'account-not-found'
  /** The league is published: the transfer goes only into a league nobody can see yet. */
  | 'league-published'
  /** The league holds seasons, teams or people the transfer did not make (T-608). */
  | 'league-has-own-rows'
  /**
   * An earlier run brought the old site's ruled forfeits with the other answer to "count the
   * old site's numbers?" (S-300): nothing is changed; one game is changed by hand.
   */
  | 'forfeit-numbers-differ';

export type SourceTransferOutcome =
  | {
      readonly ok: false;
      readonly problem: SourceTransferProblem;
      /** What was done before it stopped, when it stopped part-way (the league was published). */
      readonly done?: SourceTransferDone;
      /** For forfeit-numbers-differ: the games an earlier run brought the other way. */
      readonly games?: readonly string[];
    }
  | {
      readonly ok: true;
      /** The league as the database holds it: what the script shows before --apply asks (T-724). */
      readonly league: { readonly name: string; readonly status: string };
      readonly plan: SourceTransferPlan;
      readonly done: SourceTransferDone;
      /** The record this run kept of what did not come across (step 2.288), when it wrote one. */
      readonly recordId?: string;
    };

type Counter = { -readonly [K in keyof SourceTransferCounts]: number };
const zero = (): Counter => ({
  seasons: 0,
  divisions: 0,
  teams: 0,
  people: 0,
  rosterPlaces: 0,
  games: 0,
  results: 0,
  awards: 0,
  sponsors: 0,
  plays: 0,
});

const decided = (status: string) => status === 'final' || status === 'forfeit';

/** The weeks of a season the plan gives a weekly (per round) award, each once (T-966). */
function weeklyAwardWeeks(plan: SourceTransferPlan, seasonSourceId: string): readonly number[] {
  const weekly = new Set(plan.awardTypes.filter((t) => t.cadence === 'round').map((t) => t.key));
  return [
    ...new Set(
      plan.awards.flatMap((a) =>
        a.seasonSourceId === seasonSourceId && a.week !== null && weekly.has(a.typeKey)
          ? [a.week]
          : [],
      ),
    ),
  ];
}

/** Thrown inside a write's transaction when the league is no longer a draft (rolled back). */
class LeaguePublishedDuringRun extends Error {}

/**
 * The command runner, checking inside each write's own transaction, before the command,
 * that the league is still unpublished (review of 2.79, Low): published part-way, the
 * write is rolled back and the run stops.
 */
export function whileDraft<T extends Tx>(runner: TransactionRunner<T>): TransactionRunner<T> {
  return (context, work) =>
    runner(context, async (tx) => {
      if ((await tx.leagues.currentLeague())?.status !== 'draft') {
        throw new LeaguePublishedDuringRun('league-published');
      }
      return work(tx);
    });
}

const PLAY_PLAYER_KEYS = ['playerId', 'fromId', 'inId', 'outId'] as const;

/** A planned play with each source person replaced by the platform person's id (T-608). */
function withPersonIds(
  play: Readonly<Record<string, unknown>>,
  personIdOf: ReadonlyMap<string, string>,
): Record<string, unknown> {
  const to = (id: unknown) => (typeof id === 'string' ? (personIdOf.get(id) ?? null) : null);
  const kept: Record<string, unknown> = { ...play };
  for (const key of PLAY_PLAYER_KEYS) if (Object.hasOwn(kept, key)) kept[key] = to(kept[key]);
  if (Array.isArray(kept['playerIds']))
    kept['playerIds'] = (kept['playerIds'] as unknown[]).map(to);
  return kept;
}

export async function transferSourceExport(
  options: SourceTransferOptions,
): Promise<SourceTransferOutcome> {
  const session = sessionOf(options);
  const league = (
    await session.query<{
      id: string;
      name: string;
      time_zone: string;
      status: string;
      audience: string;
    }>(
      'select id, name, time_zone, status, audience from leagues where slug = $1 and deleted_at is null',
      [options.league],
    )
  ).rows[0];
  if (league === undefined) return { ok: false, problem: 'league-not-found' };
  if (league.status !== 'draft') return { ok: false, problem: 'league-published' };
  const account = (
    await session.query<{ id: string }>('select id from accounts where lower(email) = lower($1)', [
      options.actorEmail,
    ])
  ).rows[0];
  if (account === undefined) return { ok: false, problem: 'account-not-found' };
  const leagueId = league.id;
  const q = async <T>(sql: string, params: readonly unknown[]) =>
    (await session.query<T>(sql, [leagueId, ...params])).rows;
  /** Whether a row of the league with this id is there (in the bin or not: an admin's choice). */
  const there = async (table: string, id: string) =>
    (
      await q<{ one: number }>(`select 1 as one from ${table} where league_id = $1 and id = $2`, [
        id,
      ])
    ).length > 0;

  // The statistics the league's seasons show: its current season's (a new one copies it).
  const current = (
    await q<{ stat_keys: string[]; rules: unknown }>(
      `select stat_keys, rules from seasons
       where league_id = $1 and is_current and deleted_at is null`,
      [],
    )
  )[0];
  // The league's starting rules: its current season's, else the platform's starting set,
  // keeping at least the statistics the export holds (step 2.273, S-239).
  const leagueRules = readSeasonRules(current?.rules).rules;
  const startingRules = {
    ...leagueRules,
    statistics: sourceStatisticsSet(leagueRules.statistics, options.data),
  };
  // The minutes and 2-pointers the export holds, which no set names: the season's own
  // named list, the one list its box score and statistics page both show (fix 1, L7).
  const startingNamed = sourceStatisticsNamed(startingRules.statistics, options.data);
  const plan = planSourceTransfer(options.data, {
    timeZone: league.time_zone,
    statisticsShown: await transferredStatisticsShown(session, leagueId, options.data, {
      rules: leagueRules,
      fallback: statisticsKept(startingNamed, startingRules),
    }),
    ...(options.waiting === undefined ? {} : { waiting: options.waiting }),
    forfeitNumbers: options.forfeitNumbers ?? 'as-old-site',
  });

  // The owner's answer to "count the old site's numbers?" (S-300) must be the earlier run's:
  // a game an earlier run brought the other way (a forfeit keeping its old score, or a
  // played game keeping the ruling) refuses the run before anything changes. Only a
  // transfer sets either, and a change of the game's result clears it.
  const otherWay = await q<{ home: string; away: string }>(
    `select h.name as home, a.name as away
     from games g
     join teams h on h.league_id = g.league_id and h.id = g.home_team_id
     join teams a on a.league_id = g.league_id and a.id = g.away_team_id
     where g.league_id = $1 and g.deleted_at is null
       and ${
         (options.forfeitNumbers ?? 'as-old-site') === 'as-old-site'
           ? "g.status = 'forfeit' and g.forfeit_old_home_score is not null"
           : "g.status = 'final' and g.ruled_forfeit_team_id is not null"
       }
     order by g.starts_at, g.id`,
    [],
  );
  if (otherWay.length > 0) {
    return {
      ok: false,
      problem: 'forfeit-numbers-differ',
      games: otherWay.map((g) => `${g.home} v ${g.away}`),
    };
  }

  // Every row's id, worked out before anything is looked at (T-608).
  const idOf = (kind: SourceTransferRowKind, key: string) => sourceTransferId(leagueId, kind, key);
  const awardKey = (a: SourceTransferPlan['awards'][number]) =>
    `${a.seasonSourceId}/${a.week ?? 'season'}/${a.field}`;
  // An award is named in the report by its season, week and award, never by the winner's name.
  const typeNameOf = (key: string): string =>
    plan.awardTypes.find((t) => t.key === key)?.name ?? key;
  const divisionKey = (seasonSourceId: string, name: string) =>
    `${seasonSourceId}/${name.trim().toLowerCase()}`;
  const seasonIdOf = new Map<string, string>();
  for (const s of plan.seasons) seasonIdOf.set(s.sourceId, await idOf('season', s.sourceId));
  const divisionIdOf = new Map<string, string>();
  for (const d of plan.divisions) {
    const key = divisionKey(d.seasonSourceId, d.name);
    divisionIdOf.set(key, await idOf('division', key));
  }
  const teamIdOf = new Map<string, string>();
  for (const t of plan.teams) teamIdOf.set(t.sourceId, await idOf('team', t.sourceId));
  const personIdOf = new Map<string, string>();
  for (const p of plan.people) personIdOf.set(p.sourceId, await idOf('person', p.sourceId));

  // A league with rows of its own is never merged into (T-608).
  const ours = (ids: Iterable<string>) => [...ids];
  const foreign = async (table: string, ids: readonly string[]) =>
    (
      await q<{ n: number }>(
        `select count(*)::int as n from ${table}
         where league_id = $1 and deleted_at is null and not (id = any($2::uuid[]))`,
        [ids],
      )
    )[0]?.n ?? 0;
  const ownSeasonsInUse =
    (
      await q<{ n: number }>(
        `select count(*)::int as n from seasons s
         where s.league_id = $1 and s.deleted_at is null and not (s.id = any($2::uuid[]))
           and (exists (select 1 from divisions d where d.league_id = $1 and d.season_id = s.id)
             or exists (select 1 from teams t where t.league_id = $1 and t.season_id = s.id)
             or exists (select 1 from games g where g.league_id = $1 and g.season_id = s.id))`,
        [ours(seasonIdOf.values())],
      )
    )[0]?.n ?? 0;
  if (
    ownSeasonsInUse > 0 ||
    (await foreign('divisions', ours(divisionIdOf.values()))) > 0 ||
    (await foreign('teams', ours(teamIdOf.values()))) > 0 ||
    (await foreign('people', ours(personIdOf.values()))) > 0
  ) {
    return { ok: false, problem: 'league-has-own-rows' };
  }

  const clock = options.clock ?? systemClock;
  // A hosted target's database belongs to its opener; a PGlite's is made, and closed, here.
  const db =
    options.pglite !== undefined
      ? createDatabase({ kind: 'pglite', pglite: options.pglite })
      : options.on.db;
  const made = zero();
  const found = zero();
  const skipped = zero();
  const refused: SourceTransferRefusal[] = [];
  const write = !options.dryRun;
  // A walk-up the transfer brought, in a league whose audience can hold children: their age
  // is not known, so the report asks the admin to check them (S-219).
  const ageNotKnown: string[] = [];
  // The seasons this run opens (or in a dry run would open) for showing (S-226), and the
  // past ones among them, left running: the transfer never finishes a season.
  const seasonsShown: string[] = [];
  const seasonsLeftRunning: string[] = [];
  const siteTexts: SiteTextOutcome[] = [];
  const startingPagesDone: StartingPageOutcome[] = [];
  let startingPagesPublish: { outcome: StartingPagesPublish; code?: string } | undefined;
  const done = () => ({
    siteTexts,
    startingPages: startingPagesDone,
    ...(startingPagesPublish === undefined ? {} : { startingPagesPublish }),
    made,
    found,
    skipped,
    refused,
    ageNotKnown,
    seasonsShown,
    seasonsLeftRunning,
  });
  // What is there, or made now, or in a dry run would be made: what later steps may use.
  const seasonsReady = new Set<string>();
  const divisionsReady = new Set<string>();
  const teamsReady = new Set<string>();
  const peopleReady = new Set<string>();
  const peopleTried = new Set<string>();
  const placesReady = new Set<string>();
  const teamOfSource = new Map(plan.teams.map((t) => [t.sourceId, t]));
  const seasonOfSource = new Map(plan.seasons.map((s) => [s.sourceId, s]));
  const personOfSource = new Map(plan.people.map((p) => [p.sourceId, p]));
  const personName = (sourceId: string) => {
    const p = personOfSource.get(sourceId);
    return p === undefined ? sourceId : `${p.firstName} ${p.lastName}`;
  };
  try {
    const deps: CommandDeps<Tx> = {
      // Each write also marks the league set up, in its own transaction (fix 3, H2): a league
      // the transfer filled is never offered the set-up.
      transaction: whileDraft(
        (write ? settingUpTransaction : commandTransaction)(db, (scope: LeagueScope) => ({
          jobs: jobsStore(scope),
          access: accessStore(scope),
          activity: activityLogStore(scope),
          leagues: leaguesStore(scope),
          divisions: divisionsStore(scope),
          scheduling: schedulingStore(scope),
          games: gamesStore(scope),
          standings: standingsStore(scope),
          scoringSessions: scoringSessionsStore(scope),
          teams: teamsStore(scope),
          people: peopleStore(scope),
          content: contentStore(scope),
          oldSitePlays: oldSitePlaysStore(scope),
          imports: importsStore(scope),
          clock,
        })),
      ),
      events: eventHandlers,
      log: () => {},
      now: () => clock.now(),
    };
    const as: CommandContext = { leagueId, accountId: account.id, requestId: 'source-transfer' };

    for (const season of plan.seasons) {
      const seasonId = seasonIdOf.get(season.sourceId) ?? '';
      if (await there('seasons', seasonId)) {
        found.seasons += 1;
        seasonsReady.add(season.sourceId);
      } else {
        const r = write
          ? await createSeason(
              as,
              { slug: season.slug, name: season.name, fixedId: seasonId },
              deps,
            )
          : undefined;
        if (r !== undefined && !r.ok) {
          refused.push({ what: 'season', name: season.name, code: r.error.code });
        } else {
          made.seasons += 1;
          seasonsReady.add(season.sourceId);
        }
      }
      const seasonReady = seasonsReady.has(season.sourceId);

      // Divisions.
      for (const division of plan.divisions.filter((d) => d.seasonSourceId === season.sourceId)) {
        const key = divisionKey(season.sourceId, division.name);
        const id = divisionIdOf.get(key) ?? '';
        if (!seasonReady) {
          skipped.divisions += 1;
          continue;
        }
        if (await there('divisions', id)) {
          found.divisions += 1;
          divisionsReady.add(key);
          continue;
        }
        const r = write
          ? await createDivision(as, { seasonId, name: division.name, fixedId: id }, deps)
          : undefined;
        if (r !== undefined && !r.ok) {
          refused.push({ what: 'division', name: division.name, code: r.error.code });
        } else {
          made.divisions += 1;
          divisionsReady.add(key);
        }
      }

      // Teams, continuing their club's team of the season before.
      for (const team of plan.teams.filter((t) => t.seasonSourceId === season.sourceId)) {
        const id = teamIdOf.get(team.sourceId) ?? '';
        if (!seasonReady) {
          skipped.teams += 1;
          continue;
        }
        if (await there('teams', id)) {
          found.teams += 1;
          teamsReady.add(team.sourceId);
          continue;
        }
        const earlier = team.sameTeamAs === null ? undefined : teamOfSource.get(team.sameTeamAs);
        const continues = team.sameTeamAs !== null && teamsReady.has(team.sameTeamAs);
        if (earlier !== undefined && !continues) {
          // Its club's earlier team was not made: listed, never a silent break (review, Medium).
          const earlierSeason = seasonOfSource.get(earlier.seasonSourceId)?.name ?? '';
          refused.push({
            what: 'lineage',
            name: `${team.name} (${season.name}) and ${earlier.name} (${earlierSeason})`,
            code: 'earlier-team-missing',
          });
        }
        const divisionKeyOfTeam =
          team.division === null ? undefined : divisionKey(season.sourceId, team.division);
        const divisionId =
          divisionKeyOfTeam !== undefined && divisionsReady.has(divisionKeyOfTeam)
            ? divisionIdOf.get(divisionKeyOfTeam)
            : undefined;
        const sameTeamAs =
          continues && team.sameTeamAs !== null ? teamIdOf.get(team.sameTeamAs) : undefined;
        const r = write
          ? await createTeam(
              as,
              {
                seasonId,
                name: team.name,
                shortName: team.shortName,
                fixedId: id,
                ...(divisionId === undefined ? {} : { divisionId }),
                ...(sameTeamAs === undefined ? {} : { sameTeamAs }),
              },
              deps,
            )
          : undefined;
        if (r !== undefined && !r.ok) {
          refused.push({ what: 'team', name: `${team.name} (${season.name})`, code: r.error.code });
        } else {
          made.teams += 1;
          teamsReady.add(team.sourceId);
        }
      }

      // People and roster places of this season's teams.
      // A roster place; a walk-up's (S-217) once its first game is published.
      const placeOne = async (place: (typeof plan.rosters)[number], addedAtGameId?: string) => {
        if (teamOfSource.get(place.teamSourceId)?.seasonSourceId !== season.sourceId) return;
        const person = personOfSource.get(place.personSourceId);
        if (person === undefined) return;
        const placeKey = `${place.teamSourceId}/${place.personSourceId}`;
        if (!teamsReady.has(place.teamSourceId)) {
          skipped.rosterPlaces += 1;
          return;
        }
        const personId = personIdOf.get(person.sourceId) ?? '';
        if (!peopleTried.has(person.sourceId)) {
          peopleTried.add(person.sourceId);
          if (await there('people', personId)) {
            found.people += 1;
            peopleReady.add(person.sourceId);
          } else {
            const r = write
              ? await createPerson(
                  as,
                  { firstName: person.firstName, lastName: person.lastName, fixedId: personId },
                  deps,
                )
              : undefined;
            if (r !== undefined && !r.ok) {
              refused.push({
                what: 'person',
                name: personName(person.sourceId),
                code: r.error.code,
              });
            } else {
              made.people += 1;
              peopleReady.add(person.sourceId);
            }
          }
        }
        if (!peopleReady.has(person.sourceId)) {
          skipped.rosterPlaces += 1;
          return;
        }
        const entryId = await idOf('roster', placeKey);
        if (await there('roster_entries', entryId)) {
          found.rosterPlaces += 1;
          placesReady.add(placeKey);
          return;
        }
        if (!write) {
          made.rosterPlaces += 1;
          placesReady.add(placeKey);
          return;
        }
        const teamId = teamIdOf.get(place.teamSourceId) ?? '';
        const input = {
          teamId,
          personId,
          role: place.role,
          fixedId: entryId,
          ...(addedAtGameId === undefined ? {} : { addedAtGameId }),
        };
        const named = `${personName(person.sourceId)} on ${teamOfSource.get(place.teamSourceId)?.name ?? ''} (${season.name})`;
        // History as it was: neither the largest size nor the lock date applies (T-744).
        let r = await addHistoryToRoster(
          as,
          {
            ...input,
            ...(place.jerseyNumber === null ? {} : { jerseyNumber: place.jerseyNumber }),
          },
          deps,
        );
        if (!r.ok && r.error.code === 'jersey-taken' && place.jerseyNumber !== null) {
          // Two players with one number on a team where numbers are unique: added without it.
          refused.push({ what: 'roster', name: named, code: 'jersey-taken' });
          r = await addHistoryToRoster(as, input, deps);
        }
        if (r.ok) {
          made.rosterPlaces += 1;
          placesReady.add(placeKey);
        } else if (r.error.code === 'already-on-team') {
          // An admin put them on the team themselves: their place is kept as it is.
          found.rosterPlaces += 1;
          placesReady.add(placeKey);
        } else refused.push({ what: 'roster', name: named, code: r.error.code });
      };
      for (const place of plan.rosters) {
        if (place.addedAtGameSourceId !== undefined) continue;
        await placeOne(place);
      }

      // Games: each added to the season's schedule draft once, published together. A game
      // already in the draft (a run cut off before publishing) is taken as made (M1).
      const games = plan.games.filter((g) => g.seasonSourceId === season.sourceId);
      const gameIds = new Map<string, string>();
      const gamesReady = new Set<string>();
      let toPublish = 0;
      const gameName = (label: string) => `${season.name}, ${label}`;
      /**
       * A ruled forfeit counted as played (S-300): if the score does not already give the
       * ruled result, two standings adjustments setting it (the team ruled against loses,
       * the other wins), then the ruling kept on the game. Both only while the game has no
       * kept ruling (fix round 1, M1): the adjustments name the game (0062), so a run cut
       * off between the two never makes them twice, and once the ruling is kept no run
       * adds them again, even after the owner took one off or emptied it from the bin.
       */
      const keepRuling = async (
        gameId: string,
        inSeason: string,
        label: string,
        ruled: { readonly forfeitingTeamSourceId: string },
        week: number,
      ) => {
        const loser = teamIdOf.get(ruled.forfeitingTeamSourceId) ?? '';
        const marked = await q<{ ruled: string | null }>(
          `select ruled_forfeit_team_id as ruled from games where league_id = $1 and id = $2`,
          [gameId],
        );
        const g = marked[0];
        if (g === undefined || g.ruled !== null) return;
        // A playoff week's game (step 2.302 part b, S-298) is not in the standings, which
        // count the regular season only: its ruling is kept on the game, with no standings
        // adjustment, which would change the regular season's records (lane 2.303's merge).
        const added = season.playoffWeeks.includes(week)
          ? ({ ok: true } as const)
          : await keepRuledForfeitAdjustments(
              as,
              {
                seasonId: inSeason,
                gameId,
                forfeitingTeamId: loser,
                reason: ruledForfeitReason(gameName(label)),
              },
              deps,
            );
        if (!added.ok) {
          refused.push({ what: 'result', name: gameName(label), code: added.error.code });
          return;
        }
        const kept = await keepRuledForfeit(as, { gameId, forfeitingTeamId: loser }, deps);
        if (!kept.ok)
          refused.push({ what: 'result', name: gameName(label), code: kept.error.code });
      };
      // Rounds (step 2.273): each source week a round of the season, "Week N", dated its
      // first game's day, added to the draft once (by an id of its own, T-608) and published
      // with its games. A round the admin has touched is theirs (T-825, as T-824 for a
      // season's state): one already there or in the draft is left as it is, so a rename
      // stands, and one a published schedule removed (its activity names it) is never
      // made again. A game an earlier run made is given its week's round only when it has
      // none (fix 1, M3): a game the admin placed stays where they put it.
      const roundIdOf = new Map<number, string>();
      // Weeks whose round the draft refused this run (a passing clash, say): their awards
      // wait, skipped as round-not-ready, so none is written with no week for good (fix 2).
      // A week a published schedule removed is the admin's call and never comes back: its
      // awards are the season's own, as an award already given is when its round is removed
      // (on delete set null), so the order of the two never matters and nothing waits for a
      // round that will not be made (merge, T-921).
      // A week the source's schedule never had, but whose weekly awards it holds, is a round
      // of its own with no day (step 2.317, T-966): its awards stay that week's, on the
      // awards page and the home's latest week, not the season's.
      const roundsNotMade = new Set<number>();
      const firstDayOf = new Map<number, string | null>();
      for (const game of games) {
        const first = firstDayOf.get(game.week);
        if (first === undefined || first === null || game.date < first) {
          firstDayOf.set(game.week, game.date);
        }
      }
      for (const week of weeklyAwardWeeks(plan, season.sourceId)) {
        if (!firstDayOf.has(week)) firstDayOf.set(week, null);
      }
      for (const [week, date] of [...firstDayOf].sort((a, b) => a[0] - b[0])) {
        const roundId = await idOf('round', `${season.sourceId}/${week}`);
        roundIdOf.set(week, roundId);
        if (!write || (await there('rounds', roundId))) continue;
        const removed =
          (
            await q<{ one: number }>(
              `select 1 as one from activity_log a
               where a.league_id = $1 and a.target_type = 'season' and a.target_id = $2
                 and a.action = 'scheduling.publish_schedule'
                 and position($3 in coalesce(a.details ->> 'roundsRemoved', '')) > 0`,
              [seasonId, roundId],
            )
          ).length > 0;
        if (removed) {
          roundIdOf.delete(week);
          continue;
        }
        const inDraft =
          (
            await q<{ one: number }>(
              `select 1 as one from schedule_drafts where league_id = $1 and season_id = $2
               and position($3 in changes::text) > 0`,
              [seasonId, roundId],
            )
          ).length > 0;
        if (inDraft) continue;
        const draft = await getScheduleDraft(as, { seasonId }, deps);
        const r = draft.ok
          ? await addDraftRound(
              as,
              {
                seasonId,
                basedOnRevision: draft.value.latestRevision,
                draftId: draft.value.draft?.id ?? null,
                version: draft.value.draft?.version ?? null,
                roundId,
                label: sourceRoundLabel(week),
                date,
              },
              deps,
            )
          : draft;
        if (r.ok) toPublish += 1;
        else {
          roundIdOf.delete(week);
          roundsNotMade.add(week);
          refused.push({
            what: 'schedule',
            name: gameName(sourceRoundLabel(week)),
            code: r.error.code,
          });
        }
      }
      for (const game of games) {
        const gameId = await sourceGameId(leagueId, season.sourceId, game.sourceId);
        gameIds.set(game.sourceId, gameId);
        if (!teamsReady.has(game.homeTeamSourceId) || !teamsReady.has(game.awayTeamSourceId)) {
          skipped.games += 1;
          continue;
        }
        if (await there('games', gameId)) {
          found.games += 1;
          gamesReady.add(game.sourceId);
          const roundId = roundIdOf.get(game.week);
          if (!write || roundId === undefined) continue;
          // Its week's round only when the game has none, in the draft as the admin left it.
          const draft = await getScheduleDraft(as, { seasonId }, deps);
          const now = draft.ok ? draft.value.result.games.find((g) => g.id === gameId) : undefined;
          // A played game's slot is not the draft's to move (publishing refuses it,
          // game-already-started): only a game not yet played is placed so.
          const notPlayed = now?.status === 'scheduled' || now?.status === 'postponed';
          if (!draft.ok || now === undefined || now.roundId !== null || !notPlayed) continue;
          const moved = await moveDraftGame(
            as,
            {
              seasonId,
              basedOnRevision: draft.value.latestRevision,
              draftId: draft.value.draft?.id ?? null,
              version: draft.value.draft?.version ?? null,
              gameId,
              roundId,
              date: now.date,
              time: now.time,
              venueId: now.venueId,
              court: now.court,
            },
            deps,
          );
          if (moved.ok) toPublish += 1;
          else
            refused.push({ what: 'schedule', name: gameName(game.label), code: moved.error.code });
          continue;
        }
        const inDraft =
          (
            await q<{ one: number }>(
              `select 1 as one from schedule_drafts where league_id = $1 and season_id = $2
               and position($3 in changes::text) > 0`,
              [seasonId, gameId],
            )
          ).length > 0;
        if (inDraft) {
          found.games += 1;
          gamesReady.add(game.sourceId);
          toPublish += 1;
          continue;
        }
        if (!write) {
          made.games += 1;
          gamesReady.add(game.sourceId);
          continue;
        }
        const draft = await getScheduleDraft(as, { seasonId }, deps);
        const r = draft.ok
          ? await addDraftGame(
              as,
              {
                seasonId,
                basedOnRevision: draft.value.latestRevision,
                draftId: draft.value.draft?.id ?? null,
                version: draft.value.draft?.version ?? null,
                gameId,
                homeTeamId: teamIdOf.get(game.homeTeamSourceId) ?? '',
                awayTeamId: teamIdOf.get(game.awayTeamSourceId) ?? '',
                roundId: roundIdOf.get(game.week) ?? null,
                date: game.date,
                time: game.time,
                venueId: null,
                court: null,
                recording: 'box-score',
              },
              deps,
            )
          : draft;
        if (!r.ok)
          refused.push({ what: 'schedule', name: gameName(game.label), code: r.error.code });
        else {
          made.games += 1;
          gamesReady.add(game.sourceId);
          toPublish += 1;
        }
      }
      if (write) await options.afterScheduleDraft?.(season.sourceId);
      if (write && toPublish > 0) {
        const draft = await getScheduleDraft(as, { seasonId }, deps);
        const r = draft.ok
          ? await publishSchedule(
              as,
              {
                seasonId,
                basedOnRevision: draft.value.latestRevision,
                draftId: draft.value.draft?.id ?? '',
                version: draft.value.draft?.version ?? 0,
              },
              deps,
            )
          : draft;
        if (!r.ok) refused.push({ what: 'schedule', name: season.name, code: r.error.code });
      }

      // Walk-ups (S-217): on their team as players added at the first game they played.
      for (const place of plan.rosters) {
        if (place.addedAtGameSourceId === undefined) continue;
        if (teamOfSource.get(place.teamSourceId)?.seasonSourceId !== season.sourceId) continue;
        const gameId = gameIds.get(place.addedAtGameSourceId);
        if (gameId === undefined || !gamesReady.has(place.addedAtGameSourceId)) {
          skipped.rosterPlaces += 1;
          continue;
        }
        // In a dry run the game is not there: the place is counted as it would be made.
        await placeOne(place, write ? gameId : undefined);
        if (
          league.audience !== 'adult' &&
          placesReady.has(`${place.teamSourceId}/${place.personSourceId}`)
        ) {
          ageNotKnown.push(`${personName(place.personSourceId)} (${season.name})`);
        }
      }

      // A game whose day the source never recorded says so (S-216), once: a game already
      // marked is left (its season may be finished since, S-226). Only while its day and time
      // are still the worked-out ones: a game the admin has moved since (which cleared the
      // mark) is never marked again by a re-run (M4 of the review).
      for (const game of games) {
        if (game.dayNotRecorded !== true || !write) continue;
        const gameId = gameIds.get(game.sourceId) ?? '';
        const stillWorkedOut = await q<{ one: number }>(
          `select 1 as one from games where league_id = $1 and id = $2 and deleted_at is null
           and not day_not_recorded
           and to_char(starts_at at time zone $3, 'YYYY-MM-DD HH24:MI') = $4`,
          [gameId, league.time_zone, `${game.date} ${game.time.slice(0, 5)}`],
        );
        if (stillWorkedOut.length === 0) continue;
        const r = await markDayNotRecorded(as, { gameId }, deps);
        if (!r.ok)
          refused.push({ what: 'schedule', name: gameName(game.label), code: r.error.code });
      }

      // Results: a decided game is left as it is.
      for (const game of games) {
        if (game.result.kind === 'not-played') continue;
        const gameId = gameIds.get(game.sourceId) ?? '';
        if (!gamesReady.has(game.sourceId)) {
          skipped.results += 1;
          continue;
        }
        const row = (
          await q<{
            status: string;
            version: number;
            old_home: number | null;
            forfeiting_team_id: string | null;
            corrected: boolean;
          }>(
            `select g.status, g.version, g.forfeit_old_home_score as old_home,
               case when g.home_score < g.away_score then g.home_team_id
                    when g.away_score < g.home_score then g.away_team_id end as forfeiting_team_id,
               exists (select 1 from game_corrections c
                       where c.league_id = g.league_id and c.game_id = g.id) as corrected
             from games g
             where g.league_id = $1 and g.id = $2 and g.deleted_at is null`,
            [gameId],
          )
        )[0];
        if (row !== undefined && decided(row.status)) {
          found.results += 1;
          // A run stopped between the forfeit and its old score: a re-run keeps the score now
          // (M1 of the review; the command is safe to repeat). Only on the transfer's own
          // forfeit as planned: the same team forfeits and nobody has corrected the game
          // (every change of a decided game writes a correction, S-7). An admin's re-ruling
          // keeps its own result, never the old site's score (M-A of the confirming look).
          const result = game.result;
          const old = result.kind === 'forfeit' ? result.oldScore : undefined;
          const asPlanned =
            result.kind === 'forfeit' &&
            row.status === 'forfeit' &&
            !row.corrected &&
            row.forfeiting_team_id === teamIdOf.get(result.forfeitingTeamSourceId);
          if (write && old !== undefined && asPlanned && row.old_home === null) {
            const kept = await keepForfeitOldScore(
              as,
              { gameId, home: old.home, away: old.away },
              deps,
            );
            if (!kept.ok)
              refused.push({ what: 'result', name: gameName(game.label), code: kept.error.code });
          }
          // A run stopped between a ruled forfeit's box score and its ruling (S-300): a
          // re-run keeps the ruling and its adjustment now, once, on an uncorrected game.
          if (
            write &&
            result.kind === 'box-score' &&
            result.ruledForfeit !== undefined &&
            row.status === 'final' &&
            !row.corrected
          ) {
            await keepRuling(gameId, seasonId, game.label, result.ruledForfeit, game.week);
          }
          continue;
        }
        if (!write) {
          made.results += 1;
          continue;
        }
        if (row === undefined) {
          // Not published (refused above): nothing to score.
          skipped.results += 1;
          continue;
        }
        const result = game.result;
        let r;
        if (result.kind === 'forfeit') {
          r = await recordForfeit(
            as,
            {
              gameId,
              version: row.version,
              forfeitingTeamId: teamIdOf.get(result.forfeitingTeamSourceId) ?? '',
            },
            deps,
          );
          // Played, then ruled a forfeit (S-218): the old score is kept on the game as a
          // note, in the same run; its lines are not carried (T-806).
          const old = result.oldScore;
          if (r.ok && old !== undefined) {
            const kept = await keepForfeitOldScore(
              as,
              { gameId, home: old.home, away: old.away },
              deps,
            );
            if (!kept.ok) {
              refused.push({ what: 'result', name: gameName(game.label), code: kept.error.code });
            }
          }
        } else {
          // A line whose roster place was not made is left out, never the game (review, Medium).
          const lines = result.lines.flatMap((line) => {
            if (!placesReady.has(`${line.teamSourceId}/${line.personSourceId}`)) {
              refused.push({
                what: 'line',
                name: `${personName(line.personSourceId)} in ${gameName(game.label)}`,
                code: 'player-not-on-team',
              });
              return [];
            }
            return [
              {
                teamId: teamIdOf.get(line.teamSourceId) ?? '',
                personId: personIdOf.get(line.personSourceId) ?? '',
                played: line.played,
                secondsPlayed: line.secondsPlayed,
                stats: { ...line.stats },
              },
            ];
          });
          r = await setBoxScore(
            as,
            {
              gameId,
              version: row.version,
              homeScore: result.home,
              awayScore: result.away,
              lines,
            },
            deps,
          );
          // Played, then ruled a forfeit, counted as the old site counted (S-300): the game
          // keeps the ruling and its result is set to it by a standings adjustment.
          if (r.ok && result.ruledForfeit !== undefined) {
            await keepRuling(gameId, seasonId, game.label, result.ruledForfeit, game.week);
          }
        }
        if (r.ok) made.results += 1;
        else refused.push({ what: 'result', name: gameName(game.label), code: r.error.code });
      }

      // Playoffs (step 2.302 part b, S-298): each week the old site marks playoffs has its
      // round marked "Playoffs", after the results, so its games are the playoff stage and
      // the standings count the regular season only. Once per round: a round whose mark
      // anyone has set or taken off (its activity names it) is left as it is, so a re-run
      // changes nothing and an admin's unmarking stands (T-825).
      for (const week of season.playoffWeeks) {
        const roundId = roundIdOf.get(week);
        if (!write || roundId === undefined) continue;
        const marked =
          (
            await q<{ one: number }>(
              `select 1 as one from activity_log a
               where a.league_id = $1 and a.target_type = 'season' and a.target_id = $2
                 and a.action = 'standings.mark_playoff_round'
                 and a.details ->> 'round' = $3`,
              [seasonId, roundId],
            )
          ).length > 0;
        if (marked) continue;
        const r = await markPlayoffRound(
          as,
          { seasonId, roundId, playoff: true, reason: sourcePlayoffReason },
          deps,
        );
        if (!r.ok && r.error.code !== 'round-has-no-games') {
          refused.push({
            what: 'schedule',
            name: gameName(sourceRoundLabel(week)),
            code: r.error.code,
          });
        }
      }

      // The bracket (step 2.304 part b, S-303): the old site's last playoff week's games 1
      // and 2 are the semifinals, each between its game's two teams, and game 3 the final,
      // between their winners; an earlier marked week stays a week. Laid out once: a season
      // whose bracket anyone has laid out or changed (its activity names it) is left as it
      // is, so a re-run changes nothing and an admin's bracket stands (T-825).
      const bracket = sourceBracket(season, games);
      if (write && bracket !== undefined) {
        const laidOut =
          (
            await q<{ one: number }>(
              `select 1 as one from activity_log a
               where a.league_id = $1 and a.target_type = 'season' and a.target_id = $2
                 and a.action = 'scheduling.set_bracket'`,
              [seasonId],
            )
          ).length > 0;
        const ready = [...bracket.semifinals, ...(bracket.final ? [bracket.final] : [])].every(
          (g) => gamesReady.has(g.sourceId),
        );
        if (!laidOut && ready) {
          const semifinal = (game: PlannedSourceGame, position: number) => ({
            round: 1,
            position,
            home: { kind: 'team' as const, teamId: teamIdOf.get(game.homeTeamSourceId) ?? '' },
            away: { kind: 'team' as const, teamId: teamIdOf.get(game.awayTeamSourceId) ?? '' },
            gameId: gameIds.get(game.sourceId) ?? null,
          });
          const r = await setBracket(
            as,
            {
              seasonId,
              slots: [
                semifinal(bracket.semifinals[0], 1),
                semifinal(bracket.semifinals[1], 2),
                {
                  round: 2,
                  position: 1,
                  home: { kind: 'winner', round: 1, position: 1 },
                  away: { kind: 'winner', round: 1, position: 2 },
                  gameId:
                    bracket.final === undefined
                      ? null
                      : (gameIds.get(bracket.final.sourceId) ?? null),
                },
              ],
            },
            deps,
          );
          if (!r.ok) {
            refused.push({
              what: 'schedule',
              name: gameName(sourceRoundLabel(season.playoffWeeks.at(-1) ?? 0)),
              code: r.error.code,
            });
          }
        }
      }

      // Ready to show once the league is published (S-226, T-823). Only what nobody has
      // chosen yet: rules where none are saved; a state only for a hidden season whose state
      // nobody has ever changed (T-824): one this run made, or one a cut-off run made and
      // never opened. Its log tells: every state change is logged as leagues.update_season
      // with the status it was given, the transfer's own opening included, so a season the
      // admin hid (after the transfer opened it) is never opened again.
      if (seasonReady) {
        const row = (
          await q<{ status: string; version: number; rules: unknown; touched: boolean }>(
            `select status, version, rules, exists (
               select 1 from activity_log a
               where a.league_id = $1 and a.target_type = 'season' and a.target_id = s.id
                 and a.action = 'leagues.update_season' and a.details ->> 'status' is not null
             ) as touched
             from seasons s
             where s.league_id = $1 and s.id = $2 and s.deleted_at is null`,
            [seasonId],
          )
        )[0];
        const opens = row === undefined || (row.status === 'draft' && !row.touched);
        if (!write) {
          // A dry run's new season (no row yet) or a still untouched hidden one: would open.
          if (opens) {
            seasonsShown.push(season.name);
            if (!season.current) seasonsLeftRunning.push(season.name);
          }
        } else if (row !== undefined) {
          let version = row.version;
          if (!readSeasonRules(row.rules).saved) {
            // The columns this season's own games hold (step 2.275, S-244, T-841), current
            // or finished: none of minutes kept, none named.
            const held = sourceSeasonStatistics(leagueRules.statistics, options.data, season);
            const seasonRules = { ...leagueRules, statistics: held.set };
            // Saving the rules works the season's standings out again (setSeasonRules).
            const ruled = await setSeasonRules(
              as,
              {
                seasonId,
                version,
                rules: seasonRules,
                confirmed: true,
                statKeys: held.named,
              },
              deps,
            );
            if (ruled.ok) version = ruled.value.version;
            else refused.push({ what: 'season', name: season.name, code: ruled.error.code });
          }
          if (opens) {
            // Running, never finished (S-226): the current one also the league's current
            // season (which stops the league's own starting season being it).
            const r = await updateSeason(
              as,
              {
                seasonId,
                version,
                status: 'active',
                ...(season.current ? { current: true } : {}),
              },
              deps,
            );
            if (r.ok) {
              seasonsShown.push(season.name);
              if (!season.current) seasonsLeftRunning.push(season.name);
            } else refused.push({ what: 'season', name: season.name, code: r.error.code });
          }
        }
      }

      // Awards (step 2.282): the season's, each on its week's round when that round is
      // there, to the person or team the plan matched when it came over, else with the
      // name kept as a note (never dropped). Every row by an id worked out from the
      // source: one already there is left as it is and counted as found.
      const seasonAwards = plan.awards.filter((a) => a.seasonSourceId === season.sourceId);
      if (seasonAwards.length > 0) {
        if (!seasonReady) skipped.awards += seasonAwards.length;
        else if (!write) {
          for (const award of seasonAwards) {
            if (await there('awards', await idOf('award', awardKey(award)))) found.awards += 1;
            else made.awards += 1;
          }
        } else {
          const typeKeys = new Set(seasonAwards.map((a) => a.typeKey));
          const types = await Promise.all(
            plan.awardTypes
              .filter((t) => typeKeys.has(t.key))
              .map(async (t) => ({
                id: await idOf('award-type', t.key),
                name: t.name,
                sourceKey: t.key,
                sortOrder: t.sortOrder,
                cadence: t.cadence,
              })),
          );
          const rows = [];
          // The people holding a roster place on a team of the season, the bin included: the
          // command refuses an award to anyone else (2.299). A winner the plan gives no place
          // in the season lands as an award with no winner and no note, since the typed name
          // is a known person's that the person rule would hide (fix 1, Medium 1); the report
          // names the award by season, week and award, and the season's other awards still
          // come (T-921). One whose planned place this run did not make waits, as any winner
          // does; one whose planned place this run tried and is not there (removed after an
          // earlier run, or refused) is named with a code of its own (fix 1, Low 3).
          const plannedTeams = new Map<string, string[]>();
          for (const r of plan.rosters) {
            if (teamOfSource.get(r.teamSourceId)?.seasonSourceId !== season.sourceId) continue;
            plannedTeams.set(r.personSourceId, [
              ...(plannedTeams.get(r.personSourceId) ?? []),
              r.teamSourceId,
            ]);
          }
          const plannedHere = new Set(plannedTeams.keys());
          const placed = new Set(
            (
              await q<{ person_id: string }>(
                `select distinct re.person_id from roster_entries re
                 join teams t on t.league_id = re.league_id and t.id = re.team_id
                 where re.league_id = $1 and t.season_id = $2`,
                [seasonId],
              )
            ).map((row) => row.person_id),
          );
          // An award whose winner or week this run did not make is skipped, counted and named
          // in the report, never written with a stand-in a later run could not mend (fix 1,
          // M3); the next run, once they are there, brings it.
          // A week with awards but no games has its own round (T-966).
          for (const award of seasonAwards) {
            // The season's own awards (2.305: champion, MVP and the rest) are on no round,
            // whichever week the old site typed them in.
            const ofSeason =
              award.week === null ||
              plan.awardTypes.find((t) => t.key === award.typeKey)?.cadence === 'season';
            const roundId = ofSeason || award.week === null ? undefined : roundIdOf.get(award.week);
            const personId =
              award.personSourceId === null ? undefined : personIdOf.get(award.personSourceId);
            const teamId =
              award.teamSourceId === null ? undefined : teamIdOf.get(award.teamSourceId);
            const noPlace = award.personSourceId !== null && !plannedHere.has(award.personSourceId);
            const personHere =
              !noPlace &&
              personId !== undefined &&
              peopleReady.has(award.personSourceId ?? '') &&
              placed.has(personId);
            const placeGone =
              !noPlace &&
              personId !== undefined &&
              peopleReady.has(award.personSourceId ?? '') &&
              !placed.has(personId) &&
              (plannedTeams.get(award.personSourceId ?? '') ?? []).every((team) =>
                teamsReady.has(team),
              );
            const teamHere = teamId !== undefined && teamsReady.has(award.teamSourceId ?? '');
            const winnerReady = noPlace
              ? true
              : award.personSourceId !== null
                ? personHere
                : award.teamSourceId !== null
                  ? teamHere
                  : award.note !== null;
            const roundReady =
              ofSeason ||
              (award.week !== null &&
                !roundsNotMade.has(award.week) &&
                (roundId === undefined || (await there('rounds', roundId))));
            if (!winnerReady || !roundReady) {
              skipped.awards += 1;
              refused.push({
                what: 'award',
                name: `${season.name}, ${awardWeekWords(award.week)}, ${typeNameOf(award.typeKey)}`,
                code: winnerReady
                  ? 'round-not-ready'
                  : placeGone
                    ? 'winner-place-gone'
                    : 'winner-not-ready',
              });
              continue;
            }
            if (noPlace) {
              refused.push({
                what: 'award',
                name: `${season.name}, ${awardWeekWords(award.week)}, ${typeNameOf(award.typeKey)}`,
                code: 'winner-not-in-season',
              });
            }
            rows.push({
              id: await idOf('award', awardKey(award)),
              sourceKey: awardKey(award),
              awardTypeId: await idOf('award-type', award.typeKey),
              roundId: roundId ?? null,
              personId: personHere ? (personId ?? null) : null,
              teamId: !personHere && teamHere ? (teamId ?? null) : null,
              note: noPlace ? null : award.note,
              sortOrder: award.sortOrder,
            });
          }
          const r = await bringTransferredAwards(as, { seasonId, types, awards: rows }, deps);
          if (r.ok) {
            made.awards += r.value.awardsMade;
            found.awards += r.value.awardsFound;
          } else {
            skipped.awards += rows.length;
            refused.push({ what: 'season', name: season.name, code: r.error.code });
          }
        }
      }
      // Sponsors (step 2.283, T-935): the season's, in the old site's order, a conference's
      // on its division. Every row by an id worked out from the source: one already there,
      // even one an admin removed, is left as it is and counted as found. A sponsor whose
      // division this run did not make is skipped and named, never put on the season in its
      // place (a later run, once the division is there, brings it).
      const seasonSponsors = plan.sponsors.filter((s) => s.seasonSourceId === season.sourceId);
      if (seasonSponsors.length > 0) {
        if (!seasonReady) skipped.sponsors += seasonSponsors.length;
        else if (!write) {
          for (const sponsor of seasonSponsors) {
            if (await there('sponsors', await idOf('sponsor', sponsor.sourceId))) {
              found.sponsors += 1;
            } else made.sponsors += 1;
          }
        } else {
          const rows = [];
          for (const sponsor of seasonSponsors) {
            const key =
              sponsor.divisionName === null
                ? null
                : divisionKey(season.sourceId, sponsor.divisionName);
            if (key !== null && !divisionsReady.has(key)) {
              skipped.sponsors += 1;
              refused.push({
                what: 'sponsor',
                name: `${season.name}, ${sponsor.name}`,
                code: 'division-not-ready',
              });
              continue;
            }
            rows.push({
              id: await idOf('sponsor', sponsor.sourceId),
              sourceKey: sponsor.sourceId,
              divisionId: key === null ? null : (divisionIdOf.get(key) ?? null),
              tier: sponsor.tier,
              name: sponsor.name,
              sortOrder: sponsor.sortOrder,
            });
          }
          const r = await bringTransferredSponsors(as, { seasonId, sponsors: rows }, deps);
          if (r.ok) {
            made.sponsors += r.value.sponsorsMade;
            found.sponsors += r.value.sponsorsFound;
          } else {
            skipped.sponsors += rows.length;
            refused.push({ what: 'season', name: season.name, code: r.error.code });
          }
        }
      }
      // Play-by-play (step 2.284, T-936): a game's plays from the old site, kept by the
      // game's own id (worked out from the source), so a second run finds them and changes
      // nothing. A game this run did not make, or a player whose person it did not make, is
      // not stood in for: the game's plays are skipped and named; a later run brings them.
      for (const log of plan.playLogs.filter((l) => l.seasonSourceId === season.sourceId)) {
        const gameId = gameIds.get(log.gameSourceId);
        const named = oldSitePlayPeople(log.plays);
        const notReady = named.filter((id) => !peopleReady.has(id));
        if (gameId === undefined || !gamesReady.has(log.gameSourceId) || notReady.length > 0) {
          skipped.plays += 1;
          refused.push({
            what: 'plays',
            name: gameName(log.label),
            code:
              gameId === undefined || !gamesReady.has(log.gameSourceId)
                ? 'game-not-ready'
                : 'person-not-ready',
          });
          continue;
        }
        if (!write) {
          const kept = await q<{ one: number }>(
            'select 1 as one from old_site_plays where league_id = $1 and game_id = $2',
            [gameId],
          );
          if (kept.length > 0) found.plays += 1;
          else made.plays += 1;
          continue;
        }
        const plays = log.plays.map((play) => withPersonIds(play, personIdOf));
        const r = await bringOldSitePlays(as, { gameId, plays }, deps);
        if (r.ok) {
          if (r.value.brought) made.plays += 1;
          else found.plays += 1;
        } else {
          skipped.plays += 1;
          refused.push({ what: 'plays', name: gameName(log.label), code: r.error.code });
        }
      }
    }
    for (const person of plan.people) {
      if (!peopleTried.has(person.sourceId)) skipped.people += 1;
    }
    // The old site's text (step 2.286, T-939, S-299): Description, About and Contact link
    // from the newest season's about_intro, about_text and instagram_url, only where the
    // league's field is still empty: what the owner typed is never overwritten. One save
    // through the owner's own command (setLeagueTexts), naming the version it read (T-46).
    if (plan.siteTexts.fill.length > 0) {
      const row = (
        await q<{
          site_description: string | null;
          site_about: string | null;
          site_rules: string | null;
          site_contact_link: string | null;
          site_show_contact_email: boolean;
          version: number;
        }>(
          `select site_description, site_about, site_rules, site_contact_link,
                  site_show_contact_email, version
           from leagues where id = $1`,
          [],
        )
      )[0];
      const now = {
        description: row?.site_description ?? null,
        about: row?.site_about ?? null,
        contactLink: row?.site_contact_link ?? null,
      };
      // A field ever filled or edited (by an earlier run or by the owner) is the owner's
      // from then on: emptied, it stays empty (fix round 1, M2; T-939). The league's own
      // log says which: every save of its words names the fields it changed.
      const touched = new Set(
        (
          await q<{ changed: string | null }>(
            `select details ->> 'changed' as changed from activity_log
             where league_id = $1 and action = 'leagues.set_texts'`,
            [],
          )
        ).flatMap((r) => (r.changed ?? '').split(',')),
      );
      const next = { ...now };
      const filling: SiteTextOutcome[] = [];
      for (const t of plan.siteTexts.fill) {
        const base = { field: t.field, key: t.key, season: t.season };
        const there = now[t.field];
        if (there === t.value) siteTexts.push({ ...base, outcome: 'already' });
        else if (there !== null) siteTexts.push({ ...base, outcome: 'kept-yours' });
        else if (touched.has(t.field)) siteTexts.push({ ...base, outcome: 'emptied-by-you' });
        else {
          next[t.field] = t.value;
          filling.push({ ...base, outcome: 'filled' });
        }
      }
      if (filling.length > 0 && write && row !== undefined) {
        const r = await setLeagueTexts(
          as,
          {
            description: next.description ?? '',
            about: next.about ?? '',
            contactLink: next.contactLink ?? '',
            rules: row.site_rules ?? '',
            showContactEmail: row.site_show_contact_email,
            version: row.version,
          },
          deps,
        );
        for (const f of filling) {
          siteTexts.push(r.ok ? f : { ...f, outcome: 'refused', code: r.error.code });
        }
      } else siteTexts.push(...filling);
    }
    /** Publishes the starting pages while no person has shaped the site's pages (T-956). */
    const publishStartingPages = async (
      draft: unknown,
    ): Promise<{ outcome: StartingPagesPublish; code?: string }> => {
      const release = (
        await q<{ number: number; pages: unknown }>(
          'select number, pages from site_releases where league_id = $1 order by number desc limit 1',
          [],
        )
      )[0];
      if (release === undefined) return { outcome: 'no-site' };
      const verdict = publishStartingPagesOf(
        draft,
        release.pages,
        startingPages(plan.siteTexts.banner),
      );
      if (verdict !== 'publish') return { outcome: verdict };
      if (!write) return { outcome: 'published' };
      const now = (
        await q<{ version: number }>('select version from sites where league_id = $1', [])
      )[0];
      if (now === undefined) return { outcome: 'no-site' };
      const r = await publishSitePages(
        as,
        { sinceRelease: release.number, draftVersion: now.version },
        deps,
      );
      return r.ok ? { outcome: 'published' } : { outcome: 'refused', code: r.error.code };
    };
    // The starting Home and Awards pages (step 2.309, S-311, T-950): the old site's order,
    // its banner's badge and second line from the export's text, written into the league's
    // DRAFT through the owner's own save (saveSitePages: the same schema, size cap and site
    // version as Edit site, T-949). A page the draft already holds is the owner's: a re-run
    // writes only a page the draft does not hold yet. Since T-956 (revising T-950's "never
    // published") the pages are also published, through the owner's own publish, while no
    // person has shaped the site's pages: the draft holds only the starting pages as started
    // and the latest release holds no pages (publishStartingPagesOf).
    const site = (
      await q<{ pages_draft: unknown; version: number }>(
        'select pages_draft, version from sites where league_id = $1',
        [],
      )
    )[0];
    if (site === undefined) {
      for (const page of ['home', 'awards'] as const) {
        startingPagesDone.push({ page, outcome: 'no-site' });
      }
    } else {
      const placed = placeStartingPages(
        parsePagesDocumentOf(site.pages_draft),
        startingPages(plan.siteTexts.banner),
      );
      if (placed.next !== undefined && write) {
        const r = await saveSitePages(as, { pages: placed.next, draftVersion: site.version }, deps);
        startingPagesDone.push(
          ...placed.outcomes.map((o) =>
            r.ok || o.outcome !== 'written'
              ? o
              : { ...o, outcome: 'refused' as const, code: r.error.code },
          ),
        );
      } else startingPagesDone.push(...placed.outcomes);
      startingPagesPublish = await publishStartingPages(placed.next ?? site.pages_draft);
    }
    // What did not come across (step 2.288): kept in the database, so nothing depends on the
    // owner keeping the export file.
    let recordId: string | undefined;
    if (write && options.leftBehind !== undefined) {
      const kept = await keepSourceTransferRecord(
        as,
        {
          fileName: options.exportName ?? null,
          record: leftBehindRecord(plan, options.leftBehind),
        },
        deps,
      );
      if (!kept.ok) throw new Error(`The transfer's record was not kept: ${kept.error.code}.`);
      recordId = kept.value.recordId;
    }
    return {
      ok: true,
      league: { name: league.name, status: league.status },
      plan,
      done: done(),
      ...(recordId === undefined ? {} : { recordId }),
    };
  } catch (error) {
    if (error instanceof LeaguePublishedDuringRun) {
      return { ok: false, problem: 'league-published', done: done() };
    }
    throw error;
  } finally {
    if (options.pglite !== undefined) await db.close();
  }
}
