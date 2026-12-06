// Step 2.58's done test, on made-up data only (T-201): a made-up tracker backup of ten
// recorded games, made the way the tracker's server makes its rows (the engine applies
// each action, then the state, the event and every line are saved), is transferred into
// a made-up league in a local database. Every box score line matches; a second run
// changes nothing; a game that differs stops the run with a plain report; a dry run
// changes nothing at all; a run cut off part-way is carried on by the next one, adding
// no one twice; and another league is never touched.
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { seasonRulesPreset } from '@srleagues/contracts';
import {
  defaultNamePolicy,
  describeTransferPlan,
  describeTransferReport,
  publicViewer,
  readGamePage,
  readStandings,
  readStatisticsTable,
} from '@srleagues/core';
import { basketball } from '@srleagues/sports';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  freshSchema,
  newAccount,
  newGame,
  newLeague,
  newPerson,
  newRosterEntry,
  newSeason,
  newStage,
  newTeam,
  one,
} from '../schema/schema.test-helper.ts';
import { createDatabase } from '../db/create-database.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { gamesReadStore } from '../stores/games-read-store.ts';
import { standingsReadStore } from '../stores/standings-read-store.ts';
import { writeDataFolder } from './data-folder.ts';
import {
  transferTrackerGames,
  type TransferTrackerGamesOptions,
  type TransferTrackerGamesWork,
} from './index.ts';

const schemaFile = fileURLToPath(new URL('../live-stats/001-schema.sql', import.meta.url));

type Input = Parameters<typeof basketball.apply>[1];
type TeamKey = 'owls' | 'foxes' | 'herons' | 'elks';

const teamNames: Record<TeamKey, string> = {
  owls: 'Riverside Owls',
  foxes: 'Hillcrest Foxes',
  herons: 'Lakeside Herons',
  elks: 'Pine Valley Elks',
};
const teamIds = Object.fromEntries(
  (Object.keys(teamNames) as TeamKey[]).map((key) => [key, randomUUID()]),
) as Record<TeamKey, string>;

type Player = { id: string; team: TeamKey; name: string; jersey: string; active: boolean };
const made = (team: TeamKey, names: readonly string[], first: number): Player[] =>
  names.map((name, i) => ({
    id: randomUUID(),
    team,
    name,
    jersey: String(first + i),
    active: true,
  }));
const players: Player[] = [
  ...made('owls', ['Sam Example', 'Kai Sample', 'Jo Testing', 'Ari Madeup', 'Lee Pretend'], 4),
  ...made('owls', ['Max Fiction', 'Ray Invented'], 20),
  ...made('foxes', ['Fox One', 'Fox Two', 'Fox Three', 'Fox Four', 'Fox Five'], 30),
  ...made('herons', ['Heron One', 'Heron Two', 'Heron Three', 'Heron Four', 'Heron Five'], 40),
  ...made('elks', ['Elk One', 'Elk Two', 'Elk Three', 'Elk Four', 'Elk Five'], 50),
];
// One who has left the tracker's lineups; their games keep their lines.
players[6] = { ...players[6]!, active: false };
const of = (team: TeamKey) => players.filter((p) => p.team === team).map((p) => p.id);

/** Ten fixtures between the owls and three opponents, the last two without a game number. */
const fixtures = Array.from({ length: 10 }, (_, g) => {
  const opponent: TeamKey = (['foxes', 'herons', 'elks'] as const)[g % 3]!;
  const home: TeamKey = g % 2 === 0 ? 'owls' : opponent;
  const away: TeamKey = home === 'owls' ? opponent : 'owls';
  const day = String(5 + g * 2).padStart(2, '0');
  return {
    id: randomUUID(),
    home,
    away,
    // 18:30 in Chicago: past midnight in UTC, so the day is judged in the league's zone.
    startsAt: `2026-01-${day}T00:30:00Z`,
    number: g < 8 ? 101 + g : null,
  };
});

/** A game's actions, much as a scorer taps them, with an end, and some twists. */
function actionsOf(g: number, home: string[], away: string[]): Input[] {
  const [h0, h1, h2, h3, h4, h5] = home as [string, string, string, string, string, string?];
  const [a0, a1, a2, a3, a4] = away as [string, string, string, string, string];
  const p = ((g % 3) + 1) as 1 | 2 | 3;
  const list: Input[] = [];
  // Game 5 sets its format first and is marked not started once before it begins again.
  if (g === 5) {
    list.push({ type: 'rules', rules: basketball.QUARTERS });
    list.push({ type: 'lineup', side: 'home', playerIds: [h0, h1, h2, h3, h4] });
    list.push({ type: 'start' }, { type: 'score', side: 'home', playerId: h0, points: 3 });
    list.push({ type: 'reset' });
  }
  list.push(
    { type: 'lineup', side: 'home', playerIds: [h0, h1, h2, h3, h4] },
    { type: 'lineup', side: 'away', playerIds: [a0, a1, a2, a3, a4] },
    { type: 'start' },
    { type: 'score', side: 'home', playerId: h0, points: 2 },
    { type: 'score', side: 'away', playerId: a1, points: 3 },
    { type: 'foul', side: 'home', playerId: h2 },
    { type: 'start' },
    { type: 'turnover', side: 'away', playerId: a0 },
    { type: 'score', side: 'home', playerId: h1, points: p },
    { type: 'timeout', side: 'away', seconds: 60 },
    { type: 'start' },
    { type: 'score', side: 'home', playerId: h4, points: 3 },
    { type: 'pause' },
    { type: 'period', period: 2 },
    ...(h5 === undefined ? [] : [{ type: 'sub', side: 'home', inId: h5, outId: h3 } as const]),
    { type: 'start' },
    { type: 'score', side: 'away', playerId: a2, points: 2 },
    { type: 'foul', side: 'away', playerId: a3 },
    { type: 'start' },
    { type: 'score', side: 'home', playerId: h0, points: 2 },
    { type: 'undo' },
    { type: 'score', side: 'home', playerId: h1, points: 2 },
    { type: 'pause' },
    { type: 'period', period: 3 },
    { type: 'start' },
    { type: 'score', side: 'away', playerId: a4, points: 1 },
    { type: 'turnover', side: 'home', playerId: h2 },
    { type: 'score', side: 'home', playerId: h2, points: 2 },
    { type: 'pause' },
    { type: 'period', period: 4 },
    { type: 'start' },
    { type: 'score', side: 'away', playerId: a0, points: 2 },
    { type: 'score', side: 'home', playerId: h4, points: 1 },
    { type: 'pause' },
    { type: 'end' },
  );
  // Game 3 is reopened in the tracker, plays an overtime period with the clock running
  // (time on court after the reopen counts), and is ended again.
  if (g === 3) {
    list.push(
      { type: 'reopen' },
      { type: 'period', period: 5 },
      { type: 'start' },
      { type: 'score', side: 'home', playerId: h1, points: 3 },
      { type: 'pause' },
      { type: 'end' },
    );
  }
  // Game 7's colors are swapped after it ended.
  if (g === 7) list.push({ type: 'colors', swapped: true });
  return list;
}

/**
 * A made-up backup, written as the tracker's server writes its rows. It is built in
 * memory and its folder written out once (see writeDataFolder): the hundreds of rows
 * written straight into a folder on disk were most of this file's setup time.
 */
async function makeBackup(dir: string) {
  const db = new PGlite();
  try {
    await fillBackup(db);
    await writeDataFolder(db, dir);
  } finally {
    await db.close();
  }
}

async function fillBackup(db: PGlite) {
  await db.exec(await readFile(schemaFile, 'utf8'));
  for (const key of Object.keys(teamNames) as TeamKey[]) {
    await db.query(
      `INSERT INTO live_stats.teams(id, slug, name, school, tracked) VALUES ($1, $2, $3, '', $4)`,
      [teamIds[key], key, teamNames[key], key === 'owls'],
    );
  }
  for (const p of players) {
    await db.query(
      'INSERT INTO live_stats.players(id, team_id, name, jersey, active) VALUES ($1, $2, $3, $4, $5)',
      [p.id, teamIds[p.team], p.name, p.jersey, p.active],
    );
  }
  const byId = new Map(players.map((p) => [p.id, p]));
  for (const [g, fixture] of fixtures.entries()) {
    // Owls' lineups: game 0 and 1 have the player who later left, on the bench.
    const owls = of('owls').filter((id) => g < 2 || id !== players[6]!.id);
    const home = fixture.home === 'owls' ? owls : of(fixture.home);
    const away = fixture.away === 'owls' ? owls : of(fixture.away);
    const created = Date.parse(fixture.startsAt) - 3_600_000;
    let state = basketball.newGame(basketball.DEFAULT_RULES, created);
    let at = Date.parse(fixture.startsAt);
    const events: unknown[][] = [];
    for (const [k, input] of actionsOf(g, home, away).entries()) {
      at += 20_000;
      const accepted = at + 150;
      const commandId = randomUUID();
      state = basketball.apply(state, input, { id: commandId, now: Math.min(accepted, at) });
      events.push([
        k + 1,
        commandId,
        JSON.stringify({ at, input }),
        new Date(accepted).toISOString(),
      ]);
    }
    const derived = basketball.derive(state);
    await db.query(
      `INSERT INTO live_stats.games(id, season, home_team_id, away_team_id, starts_at, source,
         source_ref, status, home_score, away_score, revision, state)
       VALUES ($1, '2025-26', $2, $3, $4, 'Made-up league', $5, $6, $7, $8, $9, $10)`,
      [
        fixture.id,
        teamIds[fixture.home],
        teamIds[fixture.away],
        fixture.startsAt,
        fixture.number === null ? null : `made-up:${fixture.number}`,
        state.status,
        derived.teams.home.score,
        derived.teams.away.score,
        events.length,
        JSON.stringify(state),
      ],
    );
    for (const event of events) {
      await db.query(
        `INSERT INTO live_stats.game_events(game_id, sequence, command_id, command, accepted_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [fixture.id, ...event],
      );
    }
    for (const [playerId, line] of Object.entries(derived.players)) {
      const p = byId.get(playerId)!;
      await db.query(
        `INSERT INTO live_stats.player_game_lines(game_id, player_id, team_id, name, jersey,
           appeared, points, fg1, fg2, fg3, fouls, turnovers, ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          fixture.id,
          playerId,
          teamIds[p.team],
          p.name,
          p.jersey,
          line.appeared,
          line.points,
          line.fg1,
          line.fg2,
          line.fg3,
          line.fouls,
          line.turnovers,
          Math.round(line.ms),
        ],
      );
    }
  }
  // A fixture not played yet: nothing to transfer.
  await db.query(
    `INSERT INTO live_stats.games(id, season, home_team_id, away_team_id, starts_at, status, state)
     VALUES ($1, '2025-26', $2, $3, '2026-02-20T00:30:00Z', 'scheduled', '{}')`,
    [randomUUID(), teamIds.owls, teamIds.foxes],
  );
}

/** A made-up league with the season, its four teams and its published games. */
async function makeLeague(pglite: PGlite, slug: string) {
  const l = await newLeague(pglite, slug);
  const seasonId = await newSeason(pglite, l.leagueId, l.defaultProgramId, { slug: '2025-26' });
  // The tracker kept turnovers, and a season takes a turnover only if it keeps them
  // (S-93, step 2.241), so the season the games move into keeps them.
  await pglite.query(`update seasons set status = 'active', rules = $2 where id = $1`, [
    seasonId,
    JSON.stringify({ ...seasonRulesPreset('high-school'), statistics: 'full' }),
  ]);
  const stageId = await newStage(pglite, l.leagueId, seasonId);
  const teams = {} as Record<TeamKey, string>;
  for (const key of Object.keys(teamNames) as TeamKey[]) {
    teams[key] = await newTeam(pglite, l.leagueId, seasonId, { slug: key, name: teamNames[key] });
  }
  const games: string[] = [];
  for (const fixture of fixtures) {
    games.push(
      await newGame(pglite, {
        leagueId: l.leagueId,
        seasonId,
        stageId,
        homeTeamId: teams[fixture.home],
        awayTeamId: teams[fixture.away],
        columns: {
          capture_mode: 'live',
          starts_at: fixture.startsAt,
          game_number: fixture.number,
        },
      }),
    );
  }
  // One of the owls is on the roster already, under the same name and number.
  const jo = players.find((p) => p.name === 'Jo Testing')!;
  const joId = await newPerson(pglite, l.leagueId, { firstName: 'Jo', lastName: 'Testing' });
  await newRosterEntry(pglite, l.leagueId, teams.owls, joId, { jersey: jo.jersey });
  const email = `${slug}-admin@example.test`;
  const adminId = await newAccount(pglite, email);
  await pglite.query(
    `insert into role_grants (league_id, account_id, role, scope_type) values ($1, $2, 'admin', 'league')`,
    [l.leagueId, adminId],
  );
  return { ...l, seasonId, teams, games, email };
}

/** Everything a run could change in a league, counted, with every game's version. */
async function fingerprint(pglite: PGlite, leagueId: string) {
  const out: Record<string, unknown> = {};
  for (const table of [
    'people',
    'roster_entries',
    'game_events',
    'game_states',
    'player_game_stats',
    'game_corrections',
    'activity_log',
    'scoring_sessions',
    'standings_rows',
    'jobs',
  ]) {
    out[table] = (
      await pglite.query<{ n: number }>(
        `select count(*)::int as n from ${table} where league_id = $1`,
        [leagueId],
      )
    ).rows[0]!.n;
  }
  out.games = (
    await pglite.query(
      'select id, status, version, home_score, away_score from games where league_id = $1 order by id',
      [leagueId],
    )
  ).rows;
  return out;
}

let root: string;
let backup: string;
let pglite: PGlite;

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'tracker-transfer-test-'));
  backup = path.join(root, 'backup');
  await makeBackup(backup);
  pglite = await freshSchema();
});
afterAll(async () => {
  try {
    await pglite?.close();
  } finally {
    if (root !== undefined) await rm(root, { recursive: true, force: true, maxRetries: 5 });
  }
});

const optionsFor = (
  league: { email: string },
  slug: string,
  more: Partial<TransferTrackerGamesWork> = {},
): TransferTrackerGamesOptions => ({
  pglite,
  backupFolder: backup,
  workDir: path.join(root, 'work'),
  league: slug,
  season: '2025-26',
  actorEmail: league.email,
  dryRun: false,
  withOpponents: true,
  ...more,
});

async function run(options: TransferTrackerGamesOptions) {
  const outcome = await transferTrackerGames(options);
  if (!outcome.ok) throw new Error(`setup: ${outcome.problem.kind}`);
  const words = {
    data: outcome.backup,
    timeZone: outcome.timeZone,
    withOpponents: options.withOpponents,
  };
  return {
    ...outcome,
    planText: describeTransferPlan(words, outcome.plan).join('\n'),
    reportText:
      outcome.report === null ? '' : describeTransferReport(words, outcome.report).join('\n'),
  };
}

describe('the tracker transfer (step 2.58)', () => {
  it('transfers ten games with every line matching, and a second run changes nothing', async () => {
    const league = await makeLeague(pglite, 'made-up-transfer');
    // An earlier run was cut off after making Sam a person, before putting them on the
    // team: this run finds them in the league's list and does not add them twice.
    const orphan = await newPerson(pglite, league.leagueId, {
      firstName: 'Sam',
      lastName: 'Example',
    });
    const start = await fingerprint(pglite, league.leagueId);

    // A dry run shows the plan and changes nothing.
    const dry = await run(optionsFor(league, 'made-up-transfer', { dryRun: true }));
    expect(dry.plan.ready).toBe(true);
    expect(dry.plan.games.map((g) => g.outcome.kind)).toEqual([
      ...Array<string>(10).fill('transfer'),
      'skip',
    ]);
    expect(
      dry.plan.games.slice(8, 10).map((g) => g.match.kind === 'matched' && g.match.by),
    ).toEqual(['date', 'date']);
    expect(dry.planText).toContain('10 games to transfer, 0 already here, 1 not transferred');
    expect(dry.planText).toContain('Jo Testing (#6): on the roster already');
    expect(dry.planText).toContain(
      'Sam Example (#4): in the league’s list as Sam Example but on no team: taken to be them (the same full name) and put on the roster, number 4',
    );
    expect(dry.planText).toContain('Kai Sample (#5): to be added as Kai Sample, number 5');
    expect(dry.report).toBeNull();
    expect(dry.plan.notBroughtOver).toEqual([]);
    expect(await fingerprint(pglite, league.leagueId)).toEqual(start);
    const setUp = async () =>
      await one(pglite, 'select set_up_at is not null as set_up from leagues where id = $1', [
        league.leagueId,
      ]);
    expect(await setUp()).toEqual({ set_up: false });

    // The real run: the league it fills is marked set up by its writes (fix 3, Low 5).
    const first = await run(optionsFor(league, 'made-up-transfer'));
    expect(first.report?.stopped, first.reportText).toBeNull();
    expect(await setUp()).toEqual({ set_up: true });
    expect(first.report?.transferred).toHaveLength(10);
    expect(first.reportText).toContain('Done: every box score line of 10 games matches');
    // 6 owls added (Jo was there) and 15 opponents' players.
    expect(first.report?.added).toHaveLength(6 + 15);
    // Sam is the one person they were, now on the team with their number.
    const sams = await pglite.query<{ id: string; jersey_number: string | null }>(
      `select p.id, r.jersey_number from people p
       left join roster_entries r on r.league_id = p.league_id and r.person_id = p.id
       where p.league_id = $1 and p.first_name = 'Sam' and p.last_name = 'Example'`,
      [league.leagueId],
    );
    expect(sams.rows).toEqual([{ id: orphan, jersey_number: '4' }]);
    // Every person the run made is on a roster: none is left behind.
    const orphans = await pglite.query(
      `select id from people p where league_id = $1 and not exists (
         select 1 from roster_entries r where r.league_id = p.league_id and r.person_id = p.id)`,
      [league.leagueId],
    );
    expect(orphans.rows).toEqual([]);
    // Every game's scoring session was let go: none is held.
    const held = await pglite.query('select id from scoring_sessions where league_id = $1', [
      league.leagueId,
    ]);
    expect(held.rows).toEqual([]);
    for (const [g, gameId] of league.games.entries()) {
      const row = (
        await pglite.query<{
          status: string;
          home_score: number;
          away_score: number;
          overtime_periods: number | null;
        }>('select status, home_score, away_score, overtime_periods from games where id = $1', [
          gameId,
        ])
      ).rows[0]!;
      const tracked = first.backup.games.find((game) => game.id === fixtures[g]!.id)!;
      expect(row).toEqual({
        status: 'final',
        home_score: tracked.homeScore,
        away_score: tracked.awayScore,
        // Its overtime periods, as the tracker's taps ended it (step 2.200): game 3 was
        // reopened there and won in the first overtime; every other game in regulation.
        overtime_periods: g === 3 ? 1 : 0,
      });
    }
    // Lines carry ids and numbers, never a name (T-220).
    const columns = (
      await pglite.query<{ column_name: string }>(
        `select column_name from information_schema.columns where table_name = 'player_game_stats'`,
      )
    ).rows.map((r) => r.column_name);
    expect(columns.some((c) => c.includes('name'))).toBe(false);
    // The reopened game was reopened here with a reason, as the tracker did.
    const corrections = await pglite.query(
      'select reason from game_corrections where league_id = $1',
      [league.leagueId],
    );
    expect(corrections.rows).toHaveLength(1);

    // A second run changes nothing.
    const after = await fingerprint(pglite, league.leagueId);
    const second = await run(optionsFor(league, 'made-up-transfer'));
    expect(second.report?.stopped, second.reportText).toBeNull();
    expect(second.report?.transferred).toEqual([]);
    expect(second.report?.added).toEqual([]);
    expect(second.report?.checked).toHaveLength(10);
    expect(second.reportText).toContain('Nothing to change');
    expect(await fingerprint(pglite, league.leagueId)).toEqual(after);

    // A line changed here afterwards: the next run stops at that game and says so.
    await pglite.query(
      `update player_game_stats set stats = jsonb_set(stats, '{fouls}', '7')
       where game_id = $1 and (stats ->> 'fouls')::int = 1 and played`,
      [league.games[2]],
    );
    const third = await run(optionsFor(league, 'made-up-transfer'));
    expect(third.report?.stopped?.trackerGameId).toBe(fixtures[2]!.id);
    expect(third.report?.stopped?.stop.kind).toBe('lines-differ');
    expect(third.reportText).toContain('Stopped at 2026-01-08 Riverside Owls v Pine Valley Elks');
    expect(third.reportText).toMatch(/fouls 1 in the tracker, 7 here\./u);
  });

  it('brings the other side in as a team unless asked: no person of theirs, every game in, its totals the score (step 2.233, T-770)', async () => {
    const slug = 'made-up-as-a-team';
    const league = await makeLeague(pglite, slug);
    const opponents = players.filter((p) => p.team !== 'owls');
    const dry = await run(optionsFor(league, slug, { withOpponents: false, dryRun: true }));
    expect(dry.plan.ready, dry.planText).toBe(true);
    expect(dry.plan.games.map((g) => g.outcome.kind)).toEqual([
      ...Array<string>(10).fill('transfer'),
      'skip',
    ]);
    // The other teams' players are not looked for, matched or listed.
    for (const p of opponents) expect(dry.planText).not.toContain(p.name);

    const first = await run(optionsFor(league, slug, { withOpponents: false }));
    expect(first.report?.stopped, first.reportText).toBeNull();
    expect(first.report?.transferred).toHaveLength(10);
    // The six owls not here yet, and no one else.
    expect(first.report?.added).toHaveLength(6);
    const people = await pglite.query<{ team_id: string | null }>(
      `select r.team_id from people p
       left join roster_entries r on r.league_id = p.league_id and r.person_id = p.id
       where p.league_id = $1`,
      [league.leagueId],
    );
    expect(people.rows).toHaveLength(7);
    expect(people.rows.every((r) => r.team_id === league.teams.owls)).toBe(true);
    // No line, roster entry or numbered play of another team; no row names one of them.
    const owlsOnly = await pglite.query<{ n: number }>(
      `select (select count(*) from player_game_stats where league_id = $1 and team_id <> $2)
            + (select count(*) from roster_entries where league_id = $1 and team_id <> $2)
            + (select count(*) from game_events where league_id = $1 and payload ? 'jersey')
         as n`,
      [league.leagueId, league.teams.owls],
    );
    expect(owlsOnly.rows[0]?.n).toBe(0);
    const stored = await pglite.query<{ t: string }>(
      `select coalesce(string_agg(x::text, ' '), '') as t from (
         select to_jsonb(e) as x from game_events e where league_id = $1
         union all select to_jsonb(s) from game_states s where league_id = $1
         union all select to_jsonb(l) from player_game_stats l where league_id = $1
         union all select to_jsonb(p) from people p where league_id = $1
         union all select to_jsonb(a) from activity_log a where league_id = $1
       ) rows`,
      [league.leagueId],
    );
    const text = stored.rows[0]!.t;
    for (const p of opponents) {
      expect(text).not.toContain(p.name);
      expect(text).not.toContain(p.id);
    }
    // Each game is final with the tracker's score, its other side kept as a team, whose
    // totals, read from the engine's state, are its final score.
    for (const [g, gameId] of league.games.entries()) {
      const tracked = first.backup.games.find((game) => game.id === fixtures[g]!.id)!;
      const row = (
        await pglite.query<{
          status: string;
          home_score: number;
          away_score: number;
          side_as_team: string | null;
          state: basketball.GameState;
        }>(
          `select g.status, g.home_score, g.away_score, s.side_as_team, s.state
           from games g join game_states s on s.league_id = g.league_id and s.game_id = g.id
           where g.id = $1`,
          [gameId],
        )
      ).rows[0]!;
      expect(row).toMatchObject({
        status: 'final',
        home_score: tracked.homeScore,
        away_score: tracked.awayScore,
      });
      const side = fixtures[g]!.home === 'owls' ? 'away' : 'home';
      expect(row.side_as_team).toBe(side);
      const lines = Object.values(basketball.derive(row.state).players);
      const points = lines.filter((l) => l.side === side).reduce((sum, l) => sum + l.points, 0);
      expect(points).toBe(side === 'home' ? tracked.homeScore : tracked.awayScore);
    }

    // A second run changes nothing: the stand-ins are the same ones.
    const after = await fingerprint(pglite, league.leagueId);
    const second = await run(optionsFor(league, slug, { withOpponents: false }));
    expect(second.report?.stopped, second.reportText).toBeNull();
    expect(second.report?.transferred).toEqual([]);
    expect(second.report?.checked).toHaveLength(10);
    expect(await fingerprint(pglite, league.leagueId)).toEqual(after);
  });

  it('compares each side’s Total as the game page reads it with the tracker’s, and stops naming the game, the side and the count (step 2.348)', async () => {
    const slug = 'made-up-totals';
    const league = await makeLeague(pglite, slug);
    const clean = await run(optionsFor(league, slug, { withOpponents: false }));
    expect(clean.report?.stopped, clean.reportText).toBeNull();
    expect(clean.report?.transferred).toHaveLength(10);

    // The saved other side of game 3 loses one foul: its plays are what its Total is read
    // from (it has no lines), and the score does not move.
    const g = 3;
    const gameId = league.games[g]!;
    const side = fixtures[g]!.home === 'owls' ? 'away' : 'home';
    const saved = (
      await pglite.query<{ state: { plays: { type: string; side?: string }[] } }>(
        'select state from game_states where game_id = $1',
        [gameId],
      )
    ).rows[0]!.state;
    const foul = saved.plays.findIndex((play) => play.type === 'foul' && play.side === side);
    expect(foul).toBeGreaterThanOrEqual(0);
    const plays = saved.plays.filter((_, i) => i !== foul);
    await pglite.query('update game_states set state = $2 where game_id = $1', [
      gameId,
      JSON.stringify({ ...saved, plays }),
    ]);

    const fouls = (key: TeamKey) =>
      clean.backup.games
        .find((game) => game.id === fixtures[g]!.id)!
        .lines.filter((line) => line.teamId === teamIds[key])
        .reduce((sum, line) => sum + line.fouls, 0);
    const other = fixtures[g]![side];
    const differs = await run(optionsFor(league, slug, { withOpponents: false }));
    expect(differs.report?.stopped).toEqual({
      trackerGameId: fixtures[g]!.id,
      stop: {
        kind: 'totals-differ',
        side,
        trackerTeamId: teamIds[other],
        differences: [{ what: 'fouls', tracker: fouls(other), here: fouls(other) - 1 }],
      },
    });
    expect(differs.reportText).toContain(
      `The ${side} side’s Total here (${teamNames[other]}) differs from the tracker’s:`,
    );
    expect(differs.reportText).toContain(
      `fouls ${fouls(other)} in the tracker, ${fouls(other) - 1} here.`,
    );
    // The games before it were compared again and agree.
    expect(differs.report?.checked).toHaveLength(g);
  });

  it('agrees with the load that made people of the other side: the standings, every team total and every game’s Total (step 2.233, T-771)', async () => {
    /** The league's public numbers, its ids put as the names both loads share. */
    const numbers = async (league: Awaited<ReturnType<typeof makeLeague>>) => {
      const db = createDatabase({ kind: 'pglite', pglite });
      const viewing = {
        leagueId: league.leagueId,
        viewer: publicViewer(league.leagueId),
        audience: 'adult' as const,
        policy: defaultNamePolicy,
      };
      const read = await withTransaction(db, { leagueId: league.leagueId }, async (scope) => {
        const standings = standingsReadStore(scope);
        const table = await readStatisticsTable(standings, {
          seasonId: league.seasonId,
          viewing,
        });
        const games = [];
        for (const gameId of league.games) {
          const page = await readGamePage(gamesReadStore(scope), { gameId }, viewing);
          if (!page.ok) throw new Error('setup: a game page was not read');
          games.push({
            scoreboard: page.value.scoreboard,
            totals: page.value.boxScores.map((b) => [b.side, b.totals, b.teamTurnovers]),
          });
        }
        return {
          standings: await readStandings(standings, { seasonId: league.seasonId }),
          teams: table.ok ? table.value.teams : table.error,
          games,
        };
      });
      let text = JSON.stringify(read);
      for (const [key, id] of Object.entries(league.teams)) text = text.replaceAll(id, key);
      return JSON.parse(text.replaceAll(league.seasonId, 'season')) as unknown;
    };
    const asked = await makeLeague(pglite, 'made-up-both-sides');
    const plain = await makeLeague(pglite, 'made-up-one-side');
    const withPeople = await run(optionsFor(asked, 'made-up-both-sides', { withOpponents: true }));
    const asTeam = await run(optionsFor(plain, 'made-up-one-side', { withOpponents: false }));
    expect(withPeople.report?.transferred).toHaveLength(10);
    expect(asTeam.report?.transferred).toHaveLength(10);
    const both = await numbers(asked);
    const one = await numbers(plain);
    expect(one).toEqual(both);
    // Not empty: every team has totals, and each game's other side has its counts.
    expect(JSON.stringify(one)).toContain('"fouls"');
    const marked = await pglite.query<{ n: number }>(
      `select count(*)::int as n from game_states where league_id = $1 and side_as_team is not null`,
      [plain.leagueId],
    );
    expect(marked.rows[0]?.n).toBe(10);
  });

  it('brings in only the tracked team’s people unless asked, and changes nothing while a game is blocked', async () => {
    const league = await makeLeague(pglite, 'made-up-owls-only');
    // The season asks for unique numbers, and someone on the owls wears Kai's.
    await pglite.query(
      `update seasons set rules = jsonb_set(rules, '{rosters,uniqueJerseys}', 'true') where id = $1`,
      [league.seasonId],
    );
    const pat = await newPerson(pglite, league.leagueId, { firstName: 'Pat', lastName: 'Other' });
    await newRosterEntry(pglite, league.leagueId, league.teams.owls, pat, { jersey: '5' });
    const start = await fingerprint(pglite, league.leagueId);
    const outcome = await run(optionsFor(league, 'made-up-owls-only', { withOpponents: false }));
    expect(outcome.planText).toContain(
      'Kai Sample (#5): cannot be added: this season asks for unique jersey numbers',
    );
    expect(outcome.plan.ready).toBe(false);
    expect(outcome.plan.games.slice(0, 10).every((g) => g.outcome.kind === 'blocked')).toBe(true);
    // Kai cannot be added at all; the other side comes in as a team, so no other
    // team's player is missing and --with-opponents is not offered (T-770).
    expect(outcome.planText).not.toContain('--with-opponents');
    expect(outcome.planText).not.toContain('Fox One');
    expect(outcome.report?.stopped?.stop.kind).toBe('not-ready');
    expect(outcome.reportText).toContain('Nothing was changed');
    expect(await fingerprint(pglite, league.leagueId)).toEqual(start);
  });

  it('stops before changing anything when a game would differ, with a plain report', async () => {
    const league = await makeLeague(pglite, 'made-up-differs');
    // The season plays 7-minute quarters, so every recorded game's minutes would differ.
    await pglite.query(
      `update seasons set rules = jsonb_set(rules, '{gameFormat,periodSeconds}', '420') where id = $1`,
      [league.seasonId],
    );
    const start = await fingerprint(pglite, league.leagueId);
    const outcome = await run(optionsFor(league, 'made-up-differs'));
    expect(outcome.plan.ready).toBe(false);
    expect(outcome.planText).toContain(
      'The tracker played it as 4 periods of 8 minutes (overtime 4); here it is 4 of 7 (overtime 4).',
    );
    expect(outcome.report?.stopped?.stop.kind).toBe('not-ready');
    expect(await fingerprint(pglite, league.leagueId)).toEqual(start);
  });

  it('moves nothing, people included, while the season does not keep a statistic the games hold (T-392)', async () => {
    const league = await makeLeague(pglite, 'made-up-not-kept');
    await pglite.query(
      `update seasons set rules = jsonb_set(rules, '{statistics}', '"standard"') where id = $1`,
      [league.seasonId],
    );
    const start = await fingerprint(pglite, league.leagueId);
    const outcome = await run(optionsFor(league, 'made-up-not-kept'));
    expect(outcome.plan.ready, outcome.planText).toBe(true);
    expect(outcome.report?.stopped?.stop).toEqual({
      kind: 'statistic-not-kept',
      statistic: 'turnovers',
    });
    expect(outcome.reportText).toContain('under “Statistics kept”');
    expect(outcome.report?.added).toEqual([]);
    expect(await fingerprint(pglite, league.leagueId)).toEqual(start);
  });

  it('carries on after a run cut off part-way, and leaves another league alone', async () => {
    const bystander = await makeLeague(pglite, 'made-up-bystander');
    const league = await makeLeague(pglite, 'made-up-cut-off');
    const untouched = await fingerprint(pglite, bystander.leagueId);

    // The clock stops answering part-way through the games, as if the computer died: the
    // command in flight is rolled back and the run ends there.
    let calls = 0;
    const dying = {
      now: () => {
        calls += 1;
        if (calls > 130) throw new Error('cut off');
        return Date.now();
      },
    };
    await expect(
      transferTrackerGames(optionsFor(league, 'made-up-cut-off', { clock: dying })),
    ).rejects.toThrow('cut off');
    const finalCount = async () =>
      (
        await pglite.query<{ n: number }>(
          `select count(*)::int as n from games where league_id = $1 and status = 'final'`,
          [league.leagueId],
        )
      ).rows[0]!.n;
    const finalsAtCut = await finalCount();
    expect(finalsAtCut).toBeGreaterThan(0);
    expect(finalsAtCut).toBeLessThan(10);

    // Run again: it picks up where it was and ends with every game here, once.
    const again = await run(optionsFor(league, 'made-up-cut-off'));
    expect(again.plan.ready).toBe(true);
    expect(again.report?.stopped, again.reportText).toBeNull();
    expect(again.report?.added).toEqual([]);
    expect(again.report?.checked).toHaveLength(finalsAtCut);
    expect(again.report?.transferred).toHaveLength(10 - finalsAtCut);
    expect(again.reportText).toContain('Done: every box score line of 10 games matches');
    expect(await finalCount()).toBe(10);
    const people = await pglite.query<{ n: number }>(
      'select count(*)::int as n from people where league_id = $1',
      [league.leagueId],
    );
    // Jo, who was there, and the 21 the first run added: no one twice.
    expect(people.rows[0]!.n).toBe(1 + 21);
    // No game still to score is held. One the cut caught as its session was being let go
    // is final already, so nothing is sent to it again; that session lapses by itself.
    const held = await pglite.query<{ status: string }>(
      `select g.status from scoring_sessions s
       join games g on g.league_id = s.league_id and g.id = s.game_id
       where s.league_id = $1`,
      [league.leagueId],
    );
    expect(held.rows.filter((row) => row.status !== 'final')).toEqual([]);
    expect(held.rows.length).toBeLessThanOrEqual(1);

    // Nothing in the other league changed.
    expect(await fingerprint(pglite, bystander.leagueId)).toEqual(untouched);
  });

  it('refuses another league’s admin before showing any plan, and changes nothing', async () => {
    const theirs = await makeLeague(pglite, 'made-up-their-league');
    const ours = await makeLeague(pglite, 'made-up-not-yours');
    const before = await fingerprint(pglite, ours.leagueId);
    const theirsBefore = await fingerprint(pglite, theirs.leagueId);
    for (const dryRun of [true, false]) {
      // Their admin names our league: refused, dry run or not, with no plan to show.
      const outcome = await transferTrackerGames(
        optionsFor(theirs, 'made-up-not-yours', { dryRun }),
      );
      expect(outcome).toEqual({ ok: false, problem: { kind: 'not-allowed' } });
    }
    expect(await fingerprint(pglite, ours.leagueId)).toEqual(before);
    expect(await fingerprint(pglite, theirs.leagueId)).toEqual(theirsBefore);
    // Our own admin may run it.
    const ok = await transferTrackerGames(optionsFor(ours, 'made-up-not-yours', { dryRun: true }));
    expect(ok.ok).toBe(true);
  });

  it('transfers a game only tried here and marked not started, never one scored here since', async () => {
    const league = await makeLeague(pglite, 'made-up-tried-here');
    const gameId = league.games[0]!;
    // Tried on this platform's tracker and marked not started (record 061): a start, then
    // the marker, with the saved state a new game at the marker's number.
    const event = (seq: number, type: string) =>
      pglite.query(
        `insert into game_events (league_id, game_id, seq, command_id, type, payload, tapped_at)
         values ($1, $2, $3, $4, $5, '{}', now())`,
        [league.leagueId, gameId, seq, randomUUID(), type],
      );
    await event(1, 'start');
    await event(2, 'reset');
    await pglite.query(
      'insert into game_states (league_id, game_id, seq, state) values ($1, $2, 2, $3)',
      [league.leagueId, gameId, JSON.stringify(basketball.newGame(basketball.QUARTERS, 0))],
    );
    const outcomeOf = async () => {
      const dry = await run(optionsFor(league, 'made-up-tried-here', { dryRun: true }));
      return dry.plan.games.find((g) => g.match.kind === 'matched' && g.match.gameId === gameId)
        ?.outcome;
    };
    expect(await outcomeOf()).toMatchObject({ kind: 'transfer', resume: false });
    // A tap after the marker: scored here, so it is not overwritten.
    await event(3, 'start');
    expect(await outcomeOf()).toMatchObject({
      kind: 'blocked',
      problem: { kind: 'scored-here' },
    });
  });

  it('says so when the league, the season or the account is not there', async () => {
    const nobody = { email: 'nobody@example.test' };
    const missing = await transferTrackerGames(optionsFor(nobody, 'no-such-league'));
    expect(missing).toEqual({ ok: false, problem: { kind: 'league-not-found' } });

    const l = await newLeague(pglite, 'made-up-no-season');
    const noSeason = await transferTrackerGames(optionsFor(nobody, 'made-up-no-season'));
    expect(noSeason).toEqual({ ok: false, problem: { kind: 'season-not-found' } });

    await newSeason(pglite, l.leagueId, l.defaultProgramId, { slug: '2025-26' });
    const noAccount = await transferTrackerGames(optionsFor(nobody, 'made-up-no-season'));
    expect(noAccount).toEqual({ ok: false, problem: { kind: 'account-not-found' } });
  });

  it('plays the games without a mercy rule the season has here, as the tracker did, and keeps them so (record 062)', async () => {
    const league = await makeLeague(pglite, 'made-up-mercy');
    // A lead of three is reached in every game: under it a foul would not stop the clock,
    // and the tracker's next start would be refused.
    await pglite.query(
      `update seasons set rules = jsonb_set(rules, '{clock,mercyLead}', '3') where id = $1`,
      [league.seasonId],
    );
    const outcome = await run(optionsFor(league, 'made-up-mercy'));
    expect(outcome.plan.ready, outcome.planText).toBe(true);
    expect(outcome.report?.stopped, outcome.reportText).toBeNull();
    expect(outcome.report?.transferred).toHaveLength(10);
    const kept = await pglite.query<{ format: { clock: { mercyLead: unknown } }; rules: object }>(
      `select g.format, s.state -> 'rules' as rules from games g
       join game_states s on s.league_id = g.league_id and s.game_id = g.id
       where g.league_id = $1`,
      [league.leagueId],
    );
    expect(kept.rows).toHaveLength(10);
    for (const row of kept.rows) {
      // The rules kept with the game say how it was played: no mercy rule.
      expect(row.format.clock.mercyLead).toBeNull();
      expect(Object.hasOwn(row.rules, 'mercyLead')).toBe(false);
      // The foul limit only marks a player, and is kept.
      expect(row.rules).toMatchObject({ playerFoulLimit: 5 });
    }
    // The season keeps its rule for the games scored here.
    const season = await pglite.query<{ mercy: number }>(
      `select (rules -> 'clock' ->> 'mercyLead')::int as mercy from seasons where id = $1`,
      [league.seasonId],
    );
    expect(season.rows).toEqual([{ mercy: 3 }]);
  });

  it('brings every roster in as it was, past the largest size and the lock date (T-744)', async () => {
    const league = await makeLeague(pglite, 'made-up-full');
    // Two at most on a team, and locked since long ago: the tracker's teams hold five.
    await pglite.query(
      `update seasons set rules = jsonb_set(rules, '{rosters}', (rules -> 'rosters') || $2::jsonb) where id = $1`,
      [league.seasonId, JSON.stringify({ minSize: null, maxSize: 2, locksOn: '2020-01-01' })],
    );
    const outcome = await run(optionsFor(league, 'made-up-full'));
    expect(outcome.plan.ready, outcome.planText).toBe(true);
    expect(outcome.report?.stopped, outcome.reportText).toBeNull();
    expect(outcome.report?.transferred).toHaveLength(10);
    const sizes = await pglite.query<{ name: string; size: number }>(
      `select t.name, count(*)::int as size from roster_entries r
       join teams t on t.league_id = r.league_id and t.id = r.team_id
       where r.league_id = $1 and r.left_on is null group by t.name order by t.name`,
      [league.leagueId],
    );
    expect(sizes.rows).toEqual(
      [
        { name: teamNames.elks, size: 5 },
        { name: teamNames.foxes, size: 5 },
        { name: teamNames.herons, size: 5 },
        { name: teamNames.owls, size: 7 },
      ].sort((a, b) => a.name.localeCompare(b.name)),
    );
  });
});
