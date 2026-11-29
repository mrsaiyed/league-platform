// The source transfer's wiring (step 2.79, P9 §1.3, F-3): the plan (planSourceTransfer,
// packages/core) carried out in one league of a local PGlite database through the
// product's normal commands, acting as one account of the league, with the context made
// as the league-making tool makes its own (step 2.125: the league, the account, a request
// id of the tool's). Each command is its own transaction. The league is never published.
//
// Twice-safe (T-604): before each step it looks for what an earlier run made, and only
// makes what is missing. A season is found by its short name, a division and a team by
// name in their season, a roster place by team and person; a person through the rosters
// of the teams the transfer made (the same name on the team made from one of their
// source teams), or else as the one person of the league with exactly that name on no
// roster at all (a run cut off between adding a person and rostering them, as the
// tracker transfer does). A game has an id worked out from the source's own ids
// (sourceGameId), so a second run finds it, and a decided game is never recorded again.
// A dry run makes the same lookups and changes nothing.
//
// Made-up data only (T-201): it takes a PGlite, never an address.
import type { PGlite } from '@electric-sql/pglite';
import {
  addDraftGame,
  addToRoster,
  createDivision,
  createPerson,
  createSeason,
  createTeam,
  eventHandlers,
  getScheduleDraft,
  planSourceTransfer,
  publishSchedule,
  recordForfeit,
  setBoxScore,
  sourceGameId,
  statisticsKept,
  systemClock,
  type Clock,
  type CommandContext,
  type CommandDeps,
  type GamesTx,
  type LeaguesTx,
  type PeopleTx,
  type SchedulingTx,
  type SourceData,
  type SourceTransferCounts,
  type SourceTransferDone,
  type SourceTransferPlan,
  type SourceTransferRefusal,
  type StandingsTx,
  type TeamsTx,
} from '@srleagues/core';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { LeagueScope } from '../db/transaction-scope.ts';
import {
  accessStore,
  activityLogStore,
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

type Tx = LeaguesTx & SchedulingTx & GamesTx & StandingsTx & TeamsTx & PeopleTx;

export type SourceTransferOptions = {
  readonly pglite: PGlite;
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
  readonly clock?: Clock;
};

export type SourceTransferProblem =
  | 'league-not-found'
  | 'account-not-found'
  /** The league is published: the transfer goes only into a league nobody can see yet. */
  | 'league-published';

export type SourceTransferOutcome =
  | { readonly ok: false; readonly problem: SourceTransferProblem }
  | { readonly ok: true; readonly plan: SourceTransferPlan; readonly done: SourceTransferDone };

type Counter = { -readonly [K in keyof SourceTransferCounts]: number };
const zero = (): Counter => ({
  seasons: 0,
  divisions: 0,
  teams: 0,
  people: 0,
  rosterPlaces: 0,
  games: 0,
  results: 0,
});

const decided = (status: string) => status === 'final' || status === 'forfeit';

export async function transferSourceExport(
  options: SourceTransferOptions,
): Promise<SourceTransferOutcome> {
  const { pglite } = options;
  const league = (
    await pglite.query<{ id: string; time_zone: string; status: string }>(
      'select id, time_zone, status from leagues where slug = $1 and deleted_at is null',
      [options.league],
    )
  ).rows[0];
  if (league === undefined) return { ok: false, problem: 'league-not-found' };
  if (league.status !== 'draft') return { ok: false, problem: 'league-published' };
  const account = (
    await pglite.query<{ id: string }>('select id from accounts where lower(email) = lower($1)', [
      options.actorEmail,
    ])
  ).rows[0];
  if (account === undefined) return { ok: false, problem: 'account-not-found' };
  const leagueId = league.id;
  const q = async <T>(sql: string, params: readonly unknown[]) =>
    (await pglite.query<T>(sql, [leagueId, ...params])).rows;

  // The statistics the league's seasons show: its current season's (a new one copies it).
  const current = (
    await q<{ stat_keys: string[]; rules: unknown }>(
      `select stat_keys, rules from seasons
       where league_id = $1 and is_current and deleted_at is null`,
      [],
    )
  )[0];
  const plan = planSourceTransfer(options.data, {
    timeZone: league.time_zone,
    statisticsShown: statisticsKept(current?.stat_keys ?? [], current?.rules),
    ...(options.waiting === undefined ? {} : { waiting: options.waiting }),
  });

  const clock = options.clock ?? systemClock;
  const db = createDatabase({ kind: 'pglite', pglite });
  const made = zero();
  const found = zero();
  const refused: SourceTransferRefusal[] = [];
  const write = !options.dryRun;
  const teamIds = new Map<string, string>();
  // People counted as to make in a dry run, so one in two seasons counts once.
  const counted = new Set<string>();
  try {
    const deps: CommandDeps<Tx> = {
      transaction: commandTransaction(db, (scope: LeagueScope) => ({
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
        clock,
      })),
      events: eventHandlers,
      log: () => {},
      now: () => clock.now(),
    };
    const as: CommandContext = { leagueId, accountId: account.id, requestId: 'source-transfer' };

    const seasonIds = new Map<string, string>();
    const personIds = new Map<string, string>();
    const teamOfSource = new Map(plan.teams.map((t) => [t.sourceId, t]));

    for (const season of plan.seasons) {
      // The season, found by its short name or made.
      let seasonId = (
        await q<{ id: string }>(
          'select id from seasons where league_id = $1 and slug = $2 and deleted_at is null order by created_at limit 1',
          [season.slug],
        )
      )[0]?.id;
      if (seasonId !== undefined) found.seasons += 1;
      else {
        made.seasons += 1;
        if (write) {
          const r = await createSeason(as, { slug: season.slug, name: season.name }, deps);
          if (!r.ok) {
            refused.push({ what: 'season', name: season.name, code: r.error.code });
            continue;
          }
          seasonId = r.value.seasonId;
        }
      }
      if (seasonId === undefined) {
        // A dry run, or a season the platform refused: everything of it is still to make.
        countUnmade(season.sourceId);
        continue;
      }
      seasonIds.set(season.sourceId, seasonId);

      // Divisions.
      const divisionIds = new Map<string, string>();
      for (const division of plan.divisions.filter((d) => d.seasonSourceId === season.sourceId)) {
        let id = (
          await q<{ id: string }>(
            `select id from divisions where league_id = $1 and season_id = $2
             and lower(btrim(name)) = lower(btrim($3)) and deleted_at is null limit 1`,
            [seasonId, division.name],
          )
        )[0]?.id;
        if (id !== undefined) found.divisions += 1;
        else {
          made.divisions += 1;
          if (write) {
            const r = await createDivision(as, { seasonId, name: division.name }, deps);
            if (!r.ok) refused.push({ what: 'division', name: division.name, code: r.error.code });
            else id = r.value.divisionId;
          }
        }
        if (id !== undefined) divisionIds.set(division.name.trim().toLowerCase(), id);
      }

      // Teams, continuing their club's team of the season before.
      for (const team of plan.teams.filter((t) => t.seasonSourceId === season.sourceId)) {
        let id = (
          await q<{ id: string }>(
            `select id from teams where league_id = $1 and season_id = $2
             and lower(btrim(name)) = lower(btrim($3)) and deleted_at is null`,
            [seasonId, team.name],
          )
        )[0]?.id;
        if (id !== undefined) found.teams += 1;
        else {
          made.teams += 1;
          if (write) {
            const divisionId =
              team.division === null
                ? undefined
                : divisionIds.get(team.division.trim().toLowerCase());
            const sameTeamAs = team.sameTeamAs === null ? undefined : teamIds.get(team.sameTeamAs);
            const r = await createTeam(
              as,
              {
                seasonId,
                name: team.name,
                shortName: team.shortName,
                ...(divisionId === undefined ? {} : { divisionId }),
                ...(sameTeamAs === undefined ? {} : { sameTeamAs }),
              },
              deps,
            );
            if (!r.ok) refused.push({ what: 'team', name: team.name, code: r.error.code });
            else id = r.value.teamId;
          }
        }
        if (id !== undefined) teamIds.set(team.sourceId, id);
      }

      // People and roster places of this season's teams.
      for (const place of plan.rosters) {
        if (teamOfSource.get(place.teamSourceId)?.seasonSourceId !== season.sourceId) continue;
        const person = plan.people.find((p) => p.sourceId === place.personSourceId);
        const teamId = teamIds.get(place.teamSourceId);
        if (person === undefined) continue;
        let personId = personIds.get(person.sourceId);
        if (personId === undefined) {
          personId = await findPerson(person.sourceId, person.firstName, person.lastName);
          if (personId !== undefined) found.people += 1;
          else if (!counted.has(person.sourceId)) {
            counted.add(person.sourceId);
            made.people += 1;
            if (write) {
              const r = await createPerson(
                as,
                { firstName: person.firstName, lastName: person.lastName },
                deps,
              );
              if (!r.ok) {
                refused.push({
                  what: 'person',
                  name: `${person.firstName} ${person.lastName}`,
                  code: r.error.code,
                });
              } else personId = r.value.personId;
            }
          }
          if (personId !== undefined) personIds.set(person.sourceId, personId);
        }
        const onTeam =
          teamId !== undefined &&
          personId !== undefined &&
          (
            await q<{ one: number }>(
              'select 1 as one from roster_entries where league_id = $1 and team_id = $2 and person_id = $3',
              [teamId, personId],
            )
          ).length > 0;
        if (onTeam) {
          found.rosterPlaces += 1;
          continue;
        }
        made.rosterPlaces += 1;
        if (!write || teamId === undefined || personId === undefined) continue;
        const input = {
          teamId,
          personId,
          role: place.role,
          ...(place.jerseyNumber === null ? {} : { jerseyNumber: place.jerseyNumber }),
        };
        let r = await addToRoster(as, input, deps);
        if (!r.ok && r.error.code === 'jersey-taken' && place.jerseyNumber !== null) {
          // Two players with one number on a team where numbers are unique: added without it.
          refused.push({
            what: 'roster',
            name: `${person.firstName} ${person.lastName}`,
            code: 'jersey-taken',
          });
          r = await addToRoster(as, { teamId, personId, role: place.role }, deps);
        }
        if (!r.ok) {
          refused.push({
            what: 'roster',
            name: `${person.firstName} ${person.lastName}`,
            code: r.error.code,
          });
        }
      }

      // Games: each added to the season's schedule draft once, published together.
      const games = plan.games.filter((g) => g.seasonSourceId === season.sourceId);
      const gameIds = new Map<string, string>();
      let added = 0;
      for (const game of games) {
        const gameId = await sourceGameId(leagueId, season.sourceId, game.sourceId);
        gameIds.set(game.sourceId, gameId);
        const there = (
          await q<{ id: string }>(
            'select id from games where league_id = $1 and id = $2 and deleted_at is null',
            [gameId],
          )
        ).length;
        if (there > 0) {
          found.games += 1;
          continue;
        }
        made.games += 1;
        const homeTeamId = teamIds.get(game.homeTeamSourceId);
        const awayTeamId = teamIds.get(game.awayTeamSourceId);
        if (!write || homeTeamId === undefined || awayTeamId === undefined) continue;
        const draft = await getScheduleDraft(as, { seasonId }, deps);
        if (!draft.ok) {
          refused.push({ what: 'schedule', name: game.date, code: draft.error.code });
          continue;
        }
        const r = await addDraftGame(
          as,
          {
            seasonId,
            basedOnRevision: draft.value.latestRevision,
            draftId: draft.value.draft?.id ?? null,
            version: draft.value.draft?.version ?? null,
            gameId,
            homeTeamId,
            awayTeamId,
            roundId: null,
            date: game.date,
            time: game.time,
            venueId: null,
            court: null,
            recording: 'box-score',
          },
          deps,
        );
        if (!r.ok) refused.push({ what: 'schedule', name: game.date, code: r.error.code });
        else added += 1;
      }
      if (write && added > 0) {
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

      // Results: a decided game is left as it is.
      for (const game of games) {
        if (game.result.kind === 'not-played') continue;
        const gameId = gameIds.get(game.sourceId);
        const row = (
          await q<{ status: string; version: number }>(
            'select status, version from games where league_id = $1 and id = $2 and deleted_at is null',
            [gameId],
          )
        )[0];
        if (row !== undefined && decided(row.status)) {
          found.results += 1;
          continue;
        }
        made.results += 1;
        if (!write || row === undefined || gameId === undefined) continue;
        const result = game.result;
        const r =
          result.kind === 'forfeit'
            ? await recordForfeit(
                as,
                {
                  gameId,
                  version: row.version,
                  forfeitingTeamId: teamIds.get(result.forfeitingTeamSourceId) ?? '',
                },
                deps,
              )
            : await setBoxScore(
                as,
                {
                  gameId,
                  version: row.version,
                  homeScore: result.home,
                  awayScore: result.away,
                  lines: result.lines.flatMap((line) => {
                    const teamId = teamIds.get(line.teamSourceId);
                    const personId = personIds.get(line.personSourceId);
                    return teamId === undefined || personId === undefined
                      ? []
                      : [
                          {
                            teamId,
                            personId,
                            played: line.played,
                            secondsPlayed: line.secondsPlayed,
                            stats: { ...line.stats },
                          },
                        ];
                  }),
                },
                deps,
              );
        if (!r.ok) refused.push({ what: 'result', name: game.date, code: r.error.code });
      }
    }
    return { ok: true, plan, done: { made, found, refused } };
  } finally {
    await db.close();
  }

  /** A season that is not there yet: all of it would be made. */
  function countUnmade(seasonSourceId: string) {
    const teams = new Set(
      plan.teams.filter((t) => t.seasonSourceId === seasonSourceId).map((t) => t.sourceId),
    );
    made.divisions += plan.divisions.filter((d) => d.seasonSourceId === seasonSourceId).length;
    made.teams += teams.size;
    for (const place of plan.rosters.filter((p) => teams.has(p.teamSourceId))) {
      made.rosterPlaces += 1;
      if (!counted.has(place.personSourceId)) {
        counted.add(place.personSourceId);
        made.people += 1;
      }
    }
    const games = plan.games.filter((g) => g.seasonSourceId === seasonSourceId);
    made.games += games.length;
    made.results += games.filter((g) => g.result.kind !== 'not-played').length;
  }

  /** The person an earlier run made for this source person, if any (T-604). */
  async function findPerson(
    sourceId: string,
    firstName: string,
    lastName: string,
  ): Promise<string | undefined> {
    const theirTeams = plan.rosters
      .filter((p) => p.personSourceId === sourceId)
      .map((p) => teamIds.get(p.teamSourceId))
      .filter((id): id is string => id !== undefined);
    if (theirTeams.length > 0) {
      const onTeam = await q<{ id: string }>(
        `select distinct p.id from roster_entries r
         join people p on p.league_id = r.league_id and p.id = r.person_id
         where r.league_id = $1 and r.team_id = any($2::uuid[])
           and p.first_name = $3 and p.last_name = $4 and p.deleted_at is null`,
        [theirTeams, firstName, lastName],
      );
      if (onTeam.length === 1) return onTeam[0]?.id;
    }
    const offRosters = await q<{ id: string }>(
      `select p.id from people p
       where p.league_id = $1 and p.first_name = $2 and p.last_name = $3
         and p.deleted_at is null and p.merged_into_id is null
         and not exists (select 1 from roster_entries r where r.league_id = $1 and r.person_id = p.id)`,
      [firstName, lastName],
    );
    return offRosters.length === 1 ? offRosters[0]?.id : undefined;
  }
}
