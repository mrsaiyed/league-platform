// Step 2.332's drill (stage 2 report, finding F2): docs/operations/association-demo.md's
// step 3 with the other schools' results. One spreadsheet, as the page says, holds the
// tracked school's games with their score cells empty and every league game between two
// other schools with its final score (the import's `Home score` and `Away score`
// columns); then the tracked school's games come from a made-up tracker backup. The table
// must show every school with its record, the tracked school's games must still transfer,
// and no game may be there twice. Every expected number below is summed by hand from the
// spreadsheet and the backup, never computed by the code under test. Made-up data only.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import {
  applyFixtureImport,
  chooseLeagueType,
  describeTransferPlan,
  eventHandlers,
  getFixtureImport,
  getScheduleDraft,
  publishSchedule,
  readFixtureImport,
  recordImportedScores,
  startFixtureImport,
  systemClock,
  type CommandContext,
  type CommandDeps,
  type ImportScoresTx,
  type LeaguesTx,
  type SchedulingTx,
  type StandingsTx,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshSchema, newLeague, one } from '../schema/schema.test-helper.ts';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import {
  accessStore,
  activityLogStore,
  divisionsStore,
  gamesStore,
  importsStore,
  jobsStore,
  leaguesStore,
  liveGamesStore,
  peopleStore,
  schedulingStore,
  scoringSessionsStore,
  standingsStore,
  teamsStore,
} from '../stores/index.ts';
import { makeBackup, structure } from './association-demo.test-helper.ts';
import { loadLeagueStructure, transferTrackerGames } from './index.ts';

const P = 'Larkvale Prep';
const N1 = 'North placeholder school 1';
const N2 = 'North placeholder school 2';
const S1 = 'South placeholder school 1';
const S2 = 'South placeholder school 2';

/**
 * The tracked school's four games, as the helper's backup holds them: 18:30 in the league's
 * zone, the evening before the backup's UTC day. Their score cells are left empty: the
 * tracker brings their results.
 */
const trackedRows = [
  `2026-01-05,18:30,${P},${N1},,`,
  `2026-01-12,18:30,${N2},${P},,`,
  `2026-01-19,18:30,${P},${N1},,`,
  `2026-01-26,18:30,${N2},${P},,`,
];
/** Five games between two other schools, with their final scores. */
const otherRows = [
  `2026-01-08,18:00,${N1},${N2},50,40`,
  `2026-01-10,18:00,${S1},${S2},45,47`,
  `2026-01-15,18:00,${N2},${S1},60,55`,
  `2026-01-17,18:00,${S2},${N1},38,41`,
  `2026-01-22,18:00,${S1},${N1},52,50`,
];
const sheet = (rows: readonly string[]) =>
  ['Date,Time,Home,Away,Home score,Away score', ...rows].join('\n');

/**
 * The table, summed by hand. Each of the tracked school's games ends 7-2 to it (the backup's
 * plays: 2 + 3 + 2 against 2). N1: beat N2 50-40, won 41-38 at S2, lost 50-52 at S1, lost
 * 2-7 and 2-7 to P. N2: lost 40-50 to N1, beat S1 60-55, lost 2-7 and 2-7 to P. S1: lost
 * 45-47 to S2, lost 55-60 at N2, beat N1 52-50. S2: beat S1 47-45, lost 38-41 to N1.
 */
const table: Record<
  string,
  [played: number, won: number, lost: number, for_: number, against: number]
> = {
  [P]: [4, 4, 0, 28, 8],
  [N1]: [5, 2, 3, 145, 144],
  [N2]: [4, 1, 3, 104, 119],
  [S1]: [3, 1, 2, 152, 157],
  [S2]: [2, 1, 1, 85, 86],
};

type DemoTx = LeaguesTx & SchedulingTx & StandingsTx & ImportScoresTx;

let pglite: PGlite;
let db: DatabaseHandle;
let root: string;
let structureFilePath: string;
let setUp: CommandDeps<DemoTx>;
let deps: CommandDeps<DemoTx>;

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'association-other-schools-'));
  structureFilePath = path.join(root, 'districts-and-schools.json');
  await writeFile(structureFilePath, JSON.stringify(structure, null, 2));
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
  const transaction = commandTransaction(db, (scope) => ({
    jobs: jobsStore(scope),
    leagues: leaguesStore(scope),
    divisions: divisionsStore(scope),
    scheduling: schedulingStore(scope),
    imports: importsStore(scope),
    games: gamesStore(scope),
    scoringSessions: scoringSessionsStore(scope),
    liveGames: liveGamesStore(scope),
    clock: systemClock,
    people: peopleStore(scope),
    teams: teamsStore(scope),
    standings: standingsStore(scope),
    access: accessStore(scope),
    activity: activityLogStore(scope),
  }));
  setUp = { transaction, events: [], log: () => {}, now: () => Date.now() };
  // Results move the table, as the website's own handlers make them.
  deps = { ...setUp, events: eventHandlers };
}, 120_000);

afterAll(async () => {
  await db.close();
  await pglite.close();
  await rm(root, { recursive: true, force: true });
});

const count = async (sql: string, params: unknown[]) =>
  (await one<{ n: number }>(pglite, sql, params)).n;

/** Page steps 1 to 3: the school-kind league, its schools, the spreadsheet, published. */
async function leagueWithSheet(slug: string, rows: readonly string[]) {
  const l = await newLeague(pglite, slug);
  const owner = await one<{ email: string }>(pglite, 'select email from accounts where id = $1', [
    l.ownerId,
  ]);
  const as: CommandContext = { leagueId: l.leagueId, accountId: l.ownerId, requestId: slug };
  const chosen = await chooseLeagueType(
    as,
    {
      type: 'school',
      leagueVersion: 1,
      seasonId: null,
      seasonVersion: null,
      newSeason: { name: '2025-26', slug: '2025-26' },
    },
    setUp,
  );
  if (!chosen.ok) throw new Error(`setup: ${JSON.stringify(chosen.error)}`);
  await pglite.query(`update leagues set audience = 'youth' where id = $1`, [l.leagueId]);
  const seasonId = chosen.value.seasonId;
  const loaded = await loadLeagueStructure({
    pglite,
    file: structureFilePath,
    league: slug,
    actorEmail: owner.email,
    dryRun: false,
  });
  if (!loaded.ok) throw new Error(`structure: ${loaded.problem.kind}`);

  // Admin → Schedule → "Import games from a spreadsheet", read as the worker reads it.
  const started = await startFixtureImport(
    as,
    { seasonId, fileName: 'larkvale-games.csv', fileText: sheet(rows) },
    setUp,
  );
  if (!started.ok) throw new Error(`import: ${started.error.code}`);
  const importId = started.value.importId;
  await setUp.transaction({ ...as, accountId: null }, (tx) => readFixtureImport(tx, importId));
  const view = await getFixtureImport(as, { importId }, setUp);
  if (!view.ok) throw new Error('no import view');
  expect(view.value.problems).toEqual([]);
  const applied = await applyFixtureImport(as, { importId, version: view.value.version }, setUp);
  if (!applied.ok) throw new Error(`apply: ${applied.error.code}`);
  const draft = await getScheduleDraft(as, { seasonId }, setUp);
  if (!draft.ok || draft.value.draft === null) throw new Error('no draft');
  const published = await publishSchedule(
    as,
    {
      seasonId,
      basedOnRevision: draft.value.latestRevision,
      draftId: draft.value.draft.id,
      version: draft.value.draft.version,
    },
    deps,
  );
  if (!published.ok) throw new Error(`publish: ${JSON.stringify(published.error)}`);
  const teams = (
    await pglite.query<{ id: string; name: string }>(
      'select id, name from teams where league_id = $1 and season_id = $2 and deleted_at is null',
      [l.leagueId, seasonId],
    )
  ).rows;
  return {
    as,
    leagueId: l.leagueId,
    seasonId,
    ownerEmail: owner.email,
    importId,
    view: view.value,
    teamIdOf: new Map(teams.map((t) => [t.name, t.id])),
    nameOf: new Map(teams.map((t) => [t.id, t.name])),
  };
}

/** Page step 4's command, as a dry run or a run, from a backup in its own folder. */
function transfer(slug: string, ownerEmail: string, backup: string, dryRun: boolean) {
  return transferTrackerGames({
    pglite,
    backupFolder: backup,
    workDir: path.join(root, `${slug}-work-${dryRun ? 'dry' : 'run'}`),
    league: slug,
    season: '2025-26',
    actorEmail: ownerEmail,
    dryRun,
    withOpponents: false,
  });
}

describe('the association demo with the other schools’ results (step 2.332)', () => {
  it('shows every school with its record, transfers the tracked school’s games, doubles none', async () => {
    const slug = 'larkvale-whole';
    const w = await leagueWithSheet(slug, [...trackedRows, ...otherRows]);
    expect(w.view).toMatchObject({ gameCount: 9, scoreCount: 5 });

    // The imported scores are recorded on the games published since.
    expect(await recordImportedScores(w.as, { importId: w.importId }, deps)).toEqual({
      ok: true,
      value: { recorded: 5, waiting: 0, refused: 0, leftAlone: 0, postponed: 0 },
    });

    // The tracker's games: the dry run finds all four, with nothing in the way.
    const backup = path.join(root, `${slug}-backup`);
    await makeBackup(w.teamIdOf, backup);
    const plan = await transfer(slug, w.ownerEmail, backup, true);
    if (!plan.ok) throw new Error(`plan: ${plan.problem.kind}`);
    expect(
      describeTransferPlan(
        { data: plan.backup, timeZone: plan.timeZone, withOpponents: false },
        plan.plan,
      ).join('\n'),
    ).toContain('4 games to transfer, 0 already here, 0 not transferred, 0 games with a problem.');
    const run = await transfer(slug, w.ownerEmail, backup, false);
    if (!run.ok) throw new Error(`run: ${run.problem.kind}`);
    expect(run.report?.stopped ?? null).toBeNull();

    // No game twice: the nine rows of the spreadsheet are the season's nine games, each
    // final, and the tracked school's four carry its players' lines.
    const games = (
      await pglite.query<{
        home_team_id: string;
        away_team_id: string;
        status: string;
        home_score: number;
        away_score: number;
      }>(
        `select home_team_id, away_team_id, status, home_score, away_score from games
         where league_id = $1 and season_id = $2 and deleted_at is null`,
        [w.leagueId, w.seasonId],
      )
    ).rows;
    expect(
      games
        .map((g) => {
          const pair = `${w.nameOf.get(g.home_team_id)}-${w.nameOf.get(g.away_team_id)}`;
          return `${g.status} ${pair} ${g.home_score}-${g.away_score}`;
        })
        .sort(),
    ).toEqual(
      [
        `final ${P}-${N1} 7-2`,
        `final ${N2}-${P} 2-7`,
        `final ${P}-${N1} 7-2`,
        `final ${N2}-${P} 2-7`,
        `final ${N1}-${N2} 50-40`,
        `final ${S1}-${S2} 45-47`,
        `final ${N2}-${S1} 60-55`,
        `final ${S2}-${N1} 38-41`,
        `final ${S1}-${N1} 52-50`,
      ].sort(),
    );
    expect(
      await count(
        `select count(distinct game_id)::int as n from player_game_stats
         where league_id = $1 and team_id = $2`,
        [w.leagueId, w.teamIdOf.get(P)],
      ),
    ).toBe(4);
    expect(
      await count(
        `select count(*)::int as n from player_game_stats where league_id = $1 and team_id <> $2`,
        [w.leagueId, w.teamIdOf.get(P)],
      ),
    ).toBe(0);

    // The table: every school with its record, as summed by hand above.
    const rows = (
      await pglite.query<{
        team_id: string;
        games_played: number;
        wins: number;
        losses: number;
        points_for: number;
        points_against: number;
      }>(
        `select team_id, games_played, wins, losses, points_for, points_against
         from standings_rows where league_id = $1 and season_id = $2`,
        [w.leagueId, w.seasonId],
      )
    ).rows;
    expect(
      Object.fromEntries(
        rows.map((r) => [
          w.nameOf.get(r.team_id),
          [r.games_played, r.wins, r.losses, r.points_for, r.points_against],
        ]),
      ),
    ).toEqual(table);

    // Run again, both: nothing is recorded or brought twice.
    expect(await recordImportedScores(w.as, { importId: w.importId }, deps)).toEqual({
      ok: true,
      value: { recorded: 0, waiting: 0, refused: 0, leftAlone: 0, postponed: 0 },
    });
    const again = await transfer(slug, w.ownerEmail, backup, false);
    if (!again.ok) throw new Error(`again: ${again.problem.kind}`);
    expect(again.plan.games.map((g) => g.outcome.kind)).toEqual([
      'already',
      'already',
      'already',
      'already',
    ]);
    expect(
      await count(
        'select count(*)::int as n from games where league_id = $1 and deleted_at is null',
        [w.leagueId],
      ),
    ).toBe(9);
  }, 240_000);

  it('blocks a tracked game whose score cells were filled, and still doubles nothing', async () => {
    // The page says to leave the tracked school's score cells empty. One filled anyway:
    // that game is decided by the import, so the transfer names it as a problem and the
    // page says to go on only when that number is 0. It is never made a second time.
    const slug = 'larkvale-filled';
    const filled = [`2026-01-05,18:30,${P},${N1},7,2`, ...trackedRows.slice(1), ...otherRows];
    const w = await leagueWithSheet(slug, filled);
    expect(w.view).toMatchObject({ gameCount: 9, scoreCount: 6 });
    expect(await recordImportedScores(w.as, { importId: w.importId }, deps)).toMatchObject({
      ok: true,
      value: { recorded: 6, waiting: 0 },
    });
    const backup = path.join(root, `${slug}-backup`);
    await makeBackup(w.teamIdOf, backup);
    const plan = await transfer(slug, w.ownerEmail, backup, true);
    if (!plan.ok) throw new Error(`plan: ${plan.problem.kind}`);
    expect(plan.plan.ready).toBe(false);
    const blocked = plan.plan.games.map((g) => g.outcome).filter((o) => o.kind === 'blocked');
    expect(blocked.map((o) => (o.kind === 'blocked' ? o.problem.kind : null))).toEqual([
      'result-entered',
    ]);
    expect(
      describeTransferPlan(
        { data: plan.backup, timeZone: plan.timeZone, withOpponents: false },
        plan.plan,
      ).join('\n'),
    ).toContain('3 games to transfer, 0 already here, 0 not transferred, 1 game with a problem.');
    expect(
      await count(
        'select count(*)::int as n from games where league_id = $1 and deleted_at is null',
        [w.leagueId],
      ),
    ).toBe(9);
  }, 240_000);
});
