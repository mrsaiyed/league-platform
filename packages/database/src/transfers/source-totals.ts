// The source totals check's reading (step 2.80): for the rows a source transfer made in one
// league of a local PGlite database, what the platform holds: each team's standings row and
// each person's season totals. Reads only; nothing is written. Each row is found by the id
// the transfer gave it (sourceTransferId), so a rename by an admin changes nothing. Then the
// comparison (compareSourceTotals, packages/core) says every difference.
//
// Where it reads: a PGlite, or a hosted target's owner session (step 2.258), as the transfer.
import {
  compareSourceTotals,
  planSourceTransfer,
  readSeasonRules,
  sourceGameId,
  sourceStatisticKeys,
  sourceTransferId,
  statisticsKept,
  type PlatformPlayerTotals,
  type PlatformTeamTotals,
  type SourceData,
  type SourceTotalsCheck,
  type SourceTransferPlan,
} from '@srleagues/core';
import {
  sessionOf,
  transferredStatisticsShown,
  type SourceTransferWhere,
} from './source-transfer.ts';

export type SourceTotalsOptions = SourceTransferWhere & SourceTotalsWork;

export type SourceTotalsWork = {
  /** The league's short name. */
  readonly league: string;
  /** What the export reader gave. */
  readonly data: SourceData;
  /** The reader's optional tables the transfer does not bring (as the transfer was given). */
  readonly waiting?: readonly { readonly table: string; readonly rows: number }[];
};

export type SourceTotalsOutcome =
  | { readonly ok: false; readonly problem: 'league-not-found' }
  | {
      readonly ok: true;
      readonly check: SourceTotalsCheck;
      /** What the transfer lists as not placed, worked out the same way. */
      readonly plan: SourceTransferPlan;
    };

type StageCount = {
  seasonSourceId: string;
  personSourceId: string;
  gamesPlayed: number;
  secondsPlayed: number;
  stats: Record<string, number>;
};

type TotalsRow = {
  season_id: string;
  person_id: string;
  games_played: number;
  seconds_played: number;
  stats: { stats?: Record<string, { total?: number }> } | null;
};

export async function checkSourceTotals(
  options: SourceTotalsOptions,
): Promise<SourceTotalsOutcome> {
  const session = sessionOf(options);
  const league = (
    await session.query<{ id: string; time_zone: string }>(
      'select id, time_zone from leagues where slug = $1 and deleted_at is null',
      [options.league],
    )
  ).rows[0];
  if (league === undefined) return { ok: false, problem: 'league-not-found' };
  const leagueId = league.id;

  const current = (
    await session.query<{ stat_keys: string[]; rules: unknown }>(
      `select stat_keys, rules from seasons
       where league_id = $1 and is_current and deleted_at is null`,
      [leagueId],
    )
  ).rows[0];
  const plan = planSourceTransfer(options.data, {
    timeZone: league.time_zone,
    statisticsShown: await transferredStatisticsShown(session, leagueId, options.data, {
      rules: readSeasonRules(current?.rules).rules,
      fallback: statisticsKept(current?.stat_keys ?? [], current?.rules),
    }),
    ...(options.waiting === undefined ? {} : { waiting: options.waiting }),
  });

  // The source's row for each platform row, by the id the transfer gave the platform's.
  const teamOfId = new Map<string, string>();
  for (const t of options.data.teams) {
    teamOfId.set(await sourceTransferId(leagueId, 'team', t.id), t.id);
  }
  const seasonOfId = new Map<string, string>();
  for (const s of options.data.seasons) {
    seasonOfId.set(await sourceTransferId(leagueId, 'season', s.id), s.id);
  }
  const personOfId = new Map<string, string>();
  for (const p of options.data.people) {
    personOfId.set(await sourceTransferId(leagueId, 'person', p.id), p.id);
  }

  const standings = await session.query<{
    team_id: string;
    games_played: number;
    wins: number;
    losses: number;
    ties: number;
    points_for: number;
    points_against: number;
  }>(
    `select team_id, games_played, wins, losses, ties, points_for, points_against
     from standings_rows where league_id = $1`,
    [leagueId],
  );
  const teams: PlatformTeamTotals[] = [];
  for (const row of standings.rows) {
    const teamSourceId = teamOfId.get(row.team_id);
    if (teamSourceId === undefined) continue;
    teams.push({
      teamSourceId,
      gamesPlayed: row.games_played,
      wins: row.wins,
      losses: row.losses,
      ties: row.ties,
      pointsFor: row.points_for,
      pointsAgainst: row.points_against,
    });
  }

  const totals = await session.query<TotalsRow>(
    `select season_id, person_id, games_played, seconds_played, stats
     from season_player_totals where league_id = $1`,
    [leagueId],
  );
  const players: PlatformPlayerTotals[] = [];
  for (const row of totals.rows) {
    const seasonSourceId = seasonOfId.get(row.season_id);
    const personSourceId = personOfId.get(row.person_id);
    if (seasonSourceId === undefined || personSourceId === undefined) continue;
    const stats: Record<string, number> = {};
    for (const key of Object.values(sourceStatisticKeys)) {
      const total = row.stats?.stats?.[key]?.total;
      if (typeof total === 'number') stats[key] = total;
    }
    players.push({
      seasonSourceId,
      personSourceId,
      gamesPlayed: row.games_played,
      secondsPlayed: row.seconds_played,
      stats,
    });
  }

  // Each stage's totals (step 2.302 part b, S-298), worked out from the decided games' own
  // lines as the statistics pages' "Regular season" and "Playoffs" do: a line counts a
  // game played when it says played, and its minutes and statistics are added up.
  const lines = await session.query<{
    season_id: string;
    person_id: string;
    stage: string;
    played: boolean;
    seconds_played: number | null;
    stats: unknown;
  }>(
    `select g.season_id, l.person_id, st.type as stage, l.played, l.seconds_played, l.stats
     from player_game_stats l
     join games g on g.league_id = l.league_id and g.id = l.game_id
     join stages st on st.league_id = g.league_id and st.season_id = g.season_id
       and st.id = g.stage_id
     where l.league_id = $1 and g.league_id = $1 and st.league_id = $1
       and g.status in ('final', 'forfeit') and g.deleted_at is null`,
    [leagueId],
  );
  const byStage = {
    regular: new Map<string, StageCount>(),
    playoff: new Map<string, StageCount>(),
  };
  for (const line of lines.rows) {
    const seasonSourceId = seasonOfId.get(line.season_id);
    const personSourceId = personOfId.get(line.person_id);
    const counts = line.stage === 'playoff' ? byStage.playoff : byStage.regular;
    if (seasonSourceId === undefined || personSourceId === undefined) continue;
    const id = `${seasonSourceId}/${personSourceId}`;
    const count = counts.get(id) ?? {
      seasonSourceId,
      personSourceId,
      gamesPlayed: 0,
      secondsPlayed: 0,
      stats: {},
    };
    if (line.played) count.gamesPlayed += 1;
    count.secondsPlayed += line.seconds_played ?? 0;
    const stats = line.stats;
    if (typeof stats === 'object' && stats !== null && !Array.isArray(stats)) {
      for (const key of Object.values(sourceStatisticKeys)) {
        const value: unknown = (stats as Record<string, unknown>)[key];
        if (typeof value === 'number') count.stats[key] = (count.stats[key] ?? 0) + value;
      }
    }
    counts.set(id, count);
  }

  // The ruled forfeits kept as played (S-300), by the source's game id.
  const ruled = new Set(
    (
      await session.query<{ id: string }>(
        `select id from games
         where league_id = $1 and ruled_forfeit_team_id is not null and deleted_at is null`,
        [leagueId],
      )
    ).rows.map((r) => r.id),
  );
  const ruledCountedAsPlayed: string[] = [];
  for (const g of options.data.games) {
    if (g.forfeitTeamId === null) continue;
    if (ruled.has(await sourceGameId(leagueId, g.seasonId, g.id))) ruledCountedAsPlayed.push(g.id);
  }

  return {
    ok: true,
    plan,
    check: compareSourceTotals(
      options.data,
      {
        teams,
        players,
        ruledCountedAsPlayed,
        playersByStage: {
          regular: [...byStage.regular.values()],
          playoff: [...byStage.playoff.values()],
        },
      },
      plan.notPlaced,
    ),
  };
}
