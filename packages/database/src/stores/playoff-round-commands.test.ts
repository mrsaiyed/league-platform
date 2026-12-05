// Step 2.302 against the real database: a round marked "Playoffs" moves its games to the
// season's playoff stage (made the first time), the standings count the regular season
// only, a decided game moved carries its correction (S-7), and taking the mark off
// counts the round again. Isolation cases are in ../isolation; the role matrix and the
// archived-season guard have their rows.
import type { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import {
  eventHandlers,
  markPlayoffRound,
  overturnResult,
  recordFinalScore,
  type CommandDeps,
  type Job,
  type StandingsTx,
  type TrackerTx,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import {
  findPublicGameFacts,
  insertPublishedGames,
  listPlayoffRounds,
  moveGamesToStage,
  updatePublishedGame,
} from '../queries/index.ts';
import {
  freshSchema,
  newGame,
  newLeague,
  newPerson,
  newProgram,
  newRound,
  newSeason,
  newStage,
  newTeam,
} from '../schema/schema.test-helper.ts';
import { accessStore } from './access-store.ts';
import { standingsReadStore } from './standings-read-store.ts';
import { listPlayerGames } from '../queries/list-player-games.ts';
import { activityLogStore } from './activity-log-store.ts';
import { gamesStore } from './games-store.ts';
import { liveGamesStore } from './live-games-store.ts';
import { scoringSessionsStore } from './scoring-sessions-store.ts';
import { standingsStore } from './standings-store.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let deps: CommandDeps<TrackerTx & StandingsTx>;
beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
  deps = {
    transaction: commandTransaction(db, (scope) => ({
      jobs: { enqueue: async (_job: Job) => {} },
      games: gamesStore(scope),
      scoringSessions: scoringSessionsStore(scope),
      liveGames: liveGamesStore(scope),
      clock: { now: () => Date.UTC(2026, 11, 6, 20, 0, 0) },
      standings: standingsStore(scope),
      access: accessStore(scope),
      activity: activityLogStore(scope),
    })),
    events: eventHandlers,
    log: () => {},
    now: () => 0,
  };
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

// Weeks 1 to 5 of the old site's shape, shortened: week 1 is the regular season (team
// 0 beats 1, team 2 beats 3); week 2 the semifinals and a final still to play (1 beats
// 0, 3 beats 2, and 1 v 3).
async function season() {
  const l = await newLeague(pglite);
  const seasonId = await newSeason(pglite, l.leagueId, await newProgram(pglite, l.leagueId));
  const teams: string[] = [];
  for (let k = 0; k < 4; k += 1) teams.push(await newTeam(pglite, l.leagueId, seasonId));
  const stageId = await newStage(pglite, l.leagueId, seasonId);
  const week1 = await newRound(pglite, l.leagueId, seasonId, 1);
  const week2 = await newRound(pglite, l.leagueId, seasonId, 2);
  const plan = [
    [week1, 0, 1, 60, 50],
    [week1, 2, 3, 55, 40],
    [week2, 1, 0, 70, 30],
    [week2, 3, 2, 61, 60],
    [week2, 1, 3, null, null],
  ] as const;
  const ctx = { leagueId: l.leagueId, accountId: l.ownerId, requestId: 'r-1' };
  const games: string[] = [];
  for (const [n, [roundId, home, away, homeScore, awayScore]] of plan.entries()) {
    const gameId = await newGame(pglite, {
      leagueId: l.leagueId,
      seasonId,
      stageId,
      homeTeamId: teams[home] ?? '',
      awayTeamId: teams[away] ?? '',
      columns: { round_id: roundId, starts_at: `2026-12-0${n + 1}T18:00:00Z` },
    });
    games.push(gameId);
    if (homeScore !== null) {
      const saved = await recordFinalScore(ctx, { gameId, version: 1, homeScore, awayScore }, deps);
      expect(saved).toMatchObject({ ok: true });
    }
  }
  return { l, ctx, seasonId, teams, games, week1, week2 };
}

type Season = Awaited<ReturnType<typeof season>>;

/** Each team's record in the saved standings, by its place in `teams`. */
async function records(s: Season) {
  const rows = await pglite.query<{ team_id: string; wins: number; losses: number }>(
    'select team_id, wins, losses from standings_rows where season_id = $1',
    [s.seasonId],
  );
  return s.teams.map((t) => {
    const row = rows.rows.find((r) => r.team_id === t);
    return row === undefined ? 'none' : `${row.wins}-${row.losses}`;
  });
}

/** Each game's stage type, in the order made. */
async function stages(s: Season) {
  const rows = await pglite.query<{ id: string; type: string }>(
    `select g.id, st.type from games g join stages st on st.id = g.stage_id
     where g.season_id = $1`,
    [s.seasonId],
  );
  return s.games.map((id) => rows.rows.find((r) => r.id === id)?.type);
}

const corrections = async (s: Season) =>
  (
    await pglite.query<{ game_id: string; reason: string }>(
      'select game_id, reason from game_corrections where league_id = $1 order by game_id',
      [s.l.leagueId],
    )
  ).rows;

describe('a round marked "Playoffs" (step 2.302)', () => {
  it('moves its games to the playoff stage and the standings count the regular season only', async () => {
    const s = await season();
    expect(await records(s)).toEqual(['1-1', '1-1', '1-1', '1-1']);
    const input = { seasonId: s.seasonId, roundId: s.week2, playoff: true };
    expect(await markPlayoffRound(s.ctx, input, deps)).toEqual({
      ok: false,
      error: { code: 'reason-needed', decided: 2 },
    });
    expect(await stages(s)).toEqual(['regular', 'regular', 'regular', 'regular', 'regular']);

    const reason = 'Week 2 was the playoffs.';
    expect(await markPlayoffRound(s.ctx, { ...input, reason }, deps)).toMatchObject({
      ok: true,
      value: { moved: 3, corrected: 2 },
    });
    expect(await stages(s)).toEqual(['regular', 'regular', 'playoff', 'playoff', 'playoff']);
    expect(await records(s)).toEqual(['1-0', '0-1', '1-0', '0-1']);
    expect(await corrections(s)).toEqual(
      [s.games[2], s.games[3]].sort().map((game_id) => ({ game_id, reason })),
    );
    const made = await pglite.query<{ type: string; name: string }>(
      'select type, name from stages where season_id = $1 order by type',
      [s.seasonId],
    );
    expect(made.rows).toEqual([
      { type: 'playoff', name: 'Playoffs' },
      { type: 'regular', name: 'Regular season' },
    ]);

    // Off again: the round counts once more, each decided game with a second correction.
    const back = await markPlayoffRound(
      s.ctx,
      { ...input, playoff: false, reason: 'Marked by mistake.' },
      deps,
    );
    expect(back).toMatchObject({ ok: true, value: { moved: 3, corrected: 2 } });
    expect(await stages(s)).toEqual(['regular', 'regular', 'regular', 'regular', 'regular']);
    expect(await records(s)).toEqual(['1-1', '1-1', '1-1', '1-1']);
    expect(await corrections(s)).toHaveLength(4);

    // And on once more: the season's one playoff stage is used again, not a second one.
    expect(await markPlayoffRound(s.ctx, { ...input, reason }, deps)).toMatchObject({ ok: true });
    const count = await pglite.query<{ n: number }>(
      'select count(*)::int as n from stages where season_id = $1',
      [s.seasonId],
    );
    expect(count.rows[0]?.n).toBe(2);
  });

  it('a final score saved in a playoff week leaves the standings as they were', async () => {
    const s = await season();
    const input = { seasonId: s.seasonId, roundId: s.week2, playoff: true, reason: 'Playoffs.' };
    expect(await markPlayoffRound(s.ctx, input, deps)).toMatchObject({ ok: true });
    const before = await records(s);
    const final = await recordFinalScore(
      s.ctx,
      { gameId: s.games[4] ?? '', version: 2, homeScore: 50, awayScore: 49 },
      deps,
    );
    expect(final).toMatchObject({ ok: true });
    expect(await records(s)).toEqual(before);
  });

  it('a game published later into a playoff round joins it there; one in a regular round does not', async () => {
    const s = await season();
    const input = { seasonId: s.seasonId, roundId: s.week2, playoff: true, reason: 'Playoffs.' };
    expect(await markPlayoffRound(s.ctx, input, deps)).toMatchObject({ ok: true });
    const added = (roundId: string) => ({
      id: randomUUID(),
      roundId,
      date: '2026-12-20',
      time: '18:00',
      venueId: null,
      court: null,
      homeTeamId: s.teams[0] ?? '',
      awayTeamId: s.teams[3] ?? '',
      captureMode: 'final' as const,
    });
    const made = [added(s.week2), added(s.week1)];
    const count = await withTransaction(db, s.ctx, (tx) =>
      insertPublishedGames(tx, s.seasonId, made),
    );
    expect(count).toBe(2);
    const types = await pglite.query<{ id: string; type: string }>(
      `select g.id, st.type from games g join stages st on st.id = g.stage_id
       where g.id = any($1::uuid[]) order by g.id`,
      [made.map((g) => g.id)],
    );
    expect(Object.fromEntries(types.rows.map((r) => [r.id, r.type]))).toEqual({
      [made[0]?.id ?? '']: 'playoff',
      [made[1]?.id ?? '']: 'regular',
    });
  });

  it('a round of another season is not found, and nothing moves', async () => {
    const s = await season();
    const other = await season();
    const input = { seasonId: s.seasonId, roundId: other.week2, playoff: true, reason: 'x' };
    expect(await markPlayoffRound(s.ctx, input, deps)).toMatchObject({
      ok: false,
      error: { code: 'round-not-found' },
    });
    expect(await stages(other)).not.toContain('playoff');
  });

  it('the database refuses a decided game moved without a correction, a second playoff stage and another type', async () => {
    const s = await season();
    const scope = s.ctx;
    await expect(
      withTransaction(db, scope, (tx) =>
        moveGamesToStage(tx, s.seasonId, [s.games[2] ?? ''], 'playoff'),
      ),
    ).rejects.toThrow(/correction/);
    // A game not decided moves without one.
    await withTransaction(db, scope, (tx) =>
      moveGamesToStage(tx, s.seasonId, [s.games[4] ?? ''], 'playoff'),
    );
    expect(await stages(s)).toEqual(['regular', 'regular', 'regular', 'regular', 'playoff']);
    await expect(
      pglite.query(
        `insert into stages (league_id, season_id, type, name) values ($1, $2, 'playoff', 'Again')`,
        [s.l.leagueId, s.seasonId],
      ),
    ).rejects.toThrow(/stages_one_playoff/);
    await expect(
      pglite.query(
        `insert into stages (league_id, season_id, type, name) values ($1, $2, 'bracket', 'B')`,
        [s.l.leagueId, s.seasonId],
      ),
    ).rejects.toThrow(/stages_type/);
  });
  it('an overturn of a playoff game is refused, and a round with an overturned game is not marked', async () => {
    // A regular game overturned first: marking its round would leave the adjustment of a
    // game the regular-season table no longer counts, so the mark is refused in words.
    const s = await season();
    const overturn = (on: Season) =>
      overturnResult(
        on.ctx,
        {
          seasonId: on.seasonId,
          gameId: on.games[2] ?? '',
          reason: 'Played an ineligible player.',
        },
        deps,
      );
    expect(await overturn(s)).toMatchObject({ ok: true });
    const overturned = await records(s);
    const input = { seasonId: s.seasonId, roundId: s.week2, playoff: true, reason: 'Playoffs.' };
    expect(await markPlayoffRound(s.ctx, input, deps)).toEqual({
      ok: false,
      error: { code: 'round-has-overturned-game' },
    });
    expect(await stages(s)).not.toContain('playoff');
    expect(await records(s)).toEqual(overturned);

    // A game already in the playoffs: the overturn is refused, the table stays as it was.
    const p = await season();
    expect(
      await markPlayoffRound(p.ctx, { ...input, seasonId: p.seasonId, roundId: p.week2 }, deps),
    ).toMatchObject({ ok: true });
    const before = await records(p);
    expect(await overturn(p)).toEqual({ ok: false, error: { code: 'playoff-game' } });
    expect(await records(p)).toEqual(before);
    const adjustments = await pglite.query(
      'select id from standings_adjustments where season_id = $1',
      [p.seasonId],
    );
    expect(adjustments.rows).toEqual([]);
  });

  it('a game a later publication moves into a playoff round takes the playoff stage, and back', async () => {
    const s = await season();
    const input = { seasonId: s.seasonId, roundId: s.week2, playoff: true, reason: 'Playoffs.' };
    expect(await markPlayoffRound(s.ctx, input, deps)).toMatchObject({ ok: true });
    const gameId = randomUUID();
    const slot = (roundId: string) => ({
      roundId,
      date: '2026-12-20',
      time: '18:00',
      venueId: null,
      court: null,
    });
    await withTransaction(db, s.ctx, (tx) =>
      insertPublishedGames(tx, s.seasonId, [
        {
          id: gameId,
          ...slot(s.week1),
          homeTeamId: s.teams[0] ?? '',
          awayTeamId: s.teams[3] ?? '',
          captureMode: 'final' as const,
        },
      ]),
    );
    const typeOf = async () =>
      (
        await pglite.query<{ type: string }>(
          'select st.type from games g join stages st on st.id = g.stage_id where g.id = $1',
          [gameId],
        )
      ).rows[0]?.type;
    expect(await typeOf()).toBe('regular');
    const move = (roundId: string) =>
      withTransaction(db, s.ctx, (tx) =>
        updatePublishedGame(tx, s.seasonId, gameId, { slot: slot(roundId) }),
      );
    expect(await move(s.week2)).toBe(true);
    expect(await typeOf()).toBe('playoff');
    // Moved within its round it stays there; moved out, it is the regular season again.
    expect(await move(s.week2)).toBe(true);
    expect(await typeOf()).toBe('playoff');
    expect(await move(s.week1)).toBe(true);
    expect(await typeOf()).toBe('regular');
  });

  it('lists each round with games, marked or not, and how many are decided', async () => {
    const s = await season();
    const input = { seasonId: s.seasonId, roundId: s.week2, playoff: true, reason: 'Playoffs.' };
    expect(await markPlayoffRound(s.ctx, input, deps)).toMatchObject({ ok: true });
    const listed = await withTransaction(db, s.ctx, (tx) => listPlayoffRounds(tx, s.seasonId));
    expect(
      [...listed].sort((a, b) => (a.roundId === s.week1 ? -1 : b.roundId === s.week1 ? 1 : 0)),
    ).toEqual([
      { roundId: s.week1, playoff: false, decided: 2 },
      { roundId: s.week2, playoff: true, decided: 2 },
    ]);
  });

  it("reads a season's statistics by stage: regular season and playoffs add up to all (step 2.303)", async () => {
    const s = await season();
    const player = await newPerson(pglite, s.l.leagueId);
    // A line of team 1 in each decided game it played: week 1 (regular), week 2 (playoffs).
    for (const [game, points] of [
      [s.games[0], 11],
      [s.games[2], 17],
    ] as const) {
      await pglite.query(
        `insert into player_game_stats (league_id, game_id, team_id, person_id, played, stats)
         values ($1, $2, $3, $4, true, $5)`,
        [s.l.leagueId, game, s.teams[1], player, JSON.stringify({ points, fouls: 2 })],
      );
    }
    const reason = 'Week 2 was the playoffs.';
    const marked = await markPlayoffRound(
      s.ctx,
      { seasonId: s.seasonId, roundId: s.week2, playoff: true, reason },
      deps,
    );
    expect(marked).toMatchObject({ ok: true });
    const read = <T>(work: (store: ReturnType<typeof standingsReadStore>) => Promise<T>) =>
      withTransaction(db, s.ctx, (scope) => work(standingsReadStore(scope)));
    const totals = async (stage?: 'regular' | 'playoff') =>
      Object.fromEntries(
        (await read((store) => store.teamStatTotals(s.seasonId, stage))).map((row) => [
          `${row.teamId === s.teams[1] ? 'team 1' : row.teamId}|${row.statKey}`,
          [row.total, row.gamesRecorded],
        ]),
      );
    const [regular, playoff, all] = [
      await totals('regular'),
      await totals('playoff'),
      await totals(),
    ];
    // Points are the team's final scores (50 in week 1, 70 in week 2), fouls its lines.
    expect(regular).toEqual({ 'team 1|fouls': [2, 1], 'team 1|points': [50, 1] });
    expect(playoff).toEqual({ 'team 1|fouls': [2, 1], 'team 1|points': [70, 1] });
    for (const key of Object.keys(all)) {
      const [r, p, a] = [regular[key], playoff[key], all[key]];
      expect((r?.[0] ?? 0) + (p?.[0] ?? 0), key).toBe(a?.[0]);
      expect((r?.[1] ?? 0) + (p?.[1] ?? 0), key).toBe(a?.[1]);
    }
    // The games a player's totals are worked out from carry the mark, and so do their lines.
    const decided = await read((store) => store.decidedGamesOf(s.seasonId, [player]));
    expect(decided.map((g) => [g.gameId, g.playoff === true]).sort()).toEqual(
      s.games
        .slice(0, 4)
        .map((id, n) => [id, n >= 2])
        .sort(),
    );
    const lines = await withTransaction(db, s.ctx, (scope) => listPlayerGames(scope, player));
    expect(lines.map((l) => [l.gameId, l.playoff === true])).toEqual([
      [s.games[0], false],
      [s.games[2], true],
    ]);
  });

  it("a game's public facts say Playoffs for a game of a marked round only (step 2.303)", async () => {
    const s = await season();
    await pglite.query(`update seasons set status = 'active' where id = $1`, [s.seasonId]);
    const playoffOf = (gameId: string | undefined) =>
      withTransaction(
        db,
        s.ctx,
        async (scope) => (await findPublicGameFacts(scope, s.seasonId, gameId ?? ''))?.playoff,
      );
    expect([await playoffOf(s.games[0]), await playoffOf(s.games[2])]).toEqual([false, false]);
    const reason = 'Week 2 was the playoffs.';
    const marked = await markPlayoffRound(
      s.ctx,
      { seasonId: s.seasonId, roundId: s.week2, playoff: true, reason },
      deps,
    );
    expect(marked).toMatchObject({ ok: true });
    expect([await playoffOf(s.games[0]), await playoffOf(s.games[2])]).toEqual([false, true]);
  });
});
