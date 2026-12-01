// Step 2.271's done test: the practice run of docs/operations/association-demo.md, on the
// made-up association (Larkvale) and a made-up tracker backup, made-up data only (T-201).
// It follows the page's steps with the functions its commands call: the league takes the
// school kind (the set-up's first screen), its districts and schools come from a file kept
// outside the repository (`npm run league:structure`), the tracked school's games are put
// in the schedule and published (Admin → Schedule), and the tracker's games come in from
// the backup (`npm run transfer:tracker`). Then the league holds one school's full season
// and the other schools as placeholders: in their districts, in the table, with no players.
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import {
  addDraftGame,
  chooseLeagueType,
  defaultNamePolicy,
  describeTransferPlan,
  publicViewer,
  publishSchedule,
  systemClock,
  type CommandContext,
  type CommandDeps,
  type LeaguesTx,
  type SchedulingTx,
  type StandingsTx,
} from '@srleagues/core';
import { basketball } from '@srleagues/sports';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshSchema, newLeague, one } from '../schema/schema.test-helper.ts';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { listPublicRoster } from '../queries/index.ts';
import {
  accessStore,
  activityLogStore,
  divisionsStore,
  gamesStore,
  jobsStore,
  leaguesStore,
  liveGamesStore,
  peopleStore,
  schedulingStore,
  scoringSessionsStore,
  standingsStore,
  teamsStore,
} from '../stores/index.ts';
import { writeDataFolder } from './data-folder.ts';
import { loadLeagueStructure, transferTrackerGames } from './index.ts';

const schemaFile = fileURLToPath(new URL('../live-stats/001-schema.sql', import.meta.url));

/** The made-up structure file, as the page shows its shape. */
const structure = {
  districts: [
    {
      name: 'Larkvale North District',
      schools: ['Larkvale Prep', 'North placeholder school 1', 'North placeholder school 2'],
    },
    {
      name: 'Larkvale South District',
      schools: ['South placeholder school 1', 'South placeholder school 2'],
    },
  ],
};
const tracked = 'Larkvale Prep';
const opponents = ['North placeholder school 1', 'North placeholder school 2'];
const prepPlayers = ['Ada Example', 'Ben Sample', 'Cy Testing', 'Di Madeup', 'Ed Pretend'];

/** Four games of the tracked school, each against a placeholder, two a week apart. */
const fixtures = Array.from({ length: 4 }, (_, g) => ({
  id: randomUUID(),
  opponent: opponents[g % 2]!,
  prepHome: g % 2 === 0,
  date: `2026-01-${String(6 + g * 7).padStart(2, '0')}`,
}));

let pglite: PGlite;
let db: DatabaseHandle;
let root: string;
let backup: string;
let structureFilePath: string;

type AllTx = LeaguesTx & SchedulingTx & StandingsTx;
let deps: CommandDeps<AllTx>;

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'association-demo-'));
  backup = path.join(root, 'tracker-backup');
  structureFilePath = path.join(root, 'districts-and-schools.json');
  await writeFile(structureFilePath, JSON.stringify(structure, null, 2));
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
  const transaction = commandTransaction(db, (scope) => ({
    jobs: jobsStore(scope),
    leagues: leaguesStore(scope),
    divisions: divisionsStore(scope),
    scheduling: schedulingStore(scope),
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
  deps = { transaction, events: [], log: () => {}, now: () => Date.now() };
}, 120_000);

afterAll(async () => {
  await db.close();
  await pglite.close();
  await rm(root, { recursive: true, force: true });
});

/** The made-up backup: the tracked school's players and its games, as the tracker writes them. */
async function makeBackup(teamIdOf: Map<string, string>) {
  const b = new PGlite();
  try {
    await b.exec(await readFile(schemaFile, 'utf8'));
    for (const name of [tracked, ...opponents]) {
      await b.query(
        `INSERT INTO live_stats.teams(id, slug, name, school, tracked) VALUES ($1, $2, $3, '', $4)`,
        [teamIdOf.get(name), name.toLowerCase().replaceAll(' ', '-'), name, name === tracked],
      );
    }
    const players = prepPlayers.map((name, i) => ({ id: randomUUID(), name, jersey: `${i + 3}` }));
    for (const p of players) {
      await b.query(
        'INSERT INTO live_stats.players(id, team_id, name, jersey, active) VALUES ($1, $2, $3, $4, true)',
        [p.id, teamIdOf.get(tracked), p.name, p.jersey],
      );
    }
    const ids = players.map((p) => p.id);
    // The placeholders' players, as the tracker kept them: only their totals come in.
    const theirs = new Map<string, { id: string; name: string; jersey: string }[]>();
    for (const name of opponents) {
      const list = [1, 2, 3, 4, 5].map((n) => ({
        id: randomUUID(),
        name: `Visitor${n} Player`,
        jersey: `${20 + n}`,
      }));
      theirs.set(name, list);
      for (const p of list) {
        await b.query(
          'INSERT INTO live_stats.players(id, team_id, name, jersey, active) VALUES ($1, $2, $3, $4, true)',
          [p.id, teamIdOf.get(name), p.name, p.jersey],
        );
      }
      players.push(...list);
    }
    for (const f of fixtures) {
      const side = f.prepHome ? 'home' : 'away';
      const other = f.prepHome ? 'away' : 'home';
      const them = theirs.get(f.opponent)!.map((p) => p.id);
      const startsAt = `${f.date}T00:30:00Z`;
      const inputs: Parameters<typeof basketball.apply>[1][] = [
        { type: 'lineup', side, playerIds: ids },
        { type: 'lineup', side: other, playerIds: them },
        { type: 'start' },
        { type: 'score', side, playerId: ids[0]!, points: 2 },
        { type: 'score', side: other, playerId: them[0]!, points: 2 },
        { type: 'foul', side, playerId: ids[1]! },
        { type: 'start' },
        { type: 'score', side, playerId: ids[2]!, points: 3 },
        { type: 'pause' },
        { type: 'period', period: 2 },
        { type: 'start' },
        { type: 'score', side, playerId: ids[3]!, points: 2 },
        { type: 'pause' },
        { type: 'end' },
      ];
      let state = basketball.newGame(basketball.DEFAULT_RULES, Date.parse(startsAt) - 3_600_000);
      let at = Date.parse(startsAt);
      const events: unknown[][] = [];
      for (const [k, input] of inputs.entries()) {
        at += 20_000;
        const commandId = randomUUID();
        state = basketball.apply(state, input, { id: commandId, now: at });
        events.push([k + 1, commandId, JSON.stringify({ at, input }), new Date(at).toISOString()]);
      }
      const derived = basketball.derive(state);
      const home = f.prepHome ? tracked : f.opponent;
      const away = f.prepHome ? f.opponent : tracked;
      await b.query(
        `INSERT INTO live_stats.games(id, season, home_team_id, away_team_id, starts_at, source,
           source_ref, status, home_score, away_score, revision, state)
         VALUES ($1, '2025-26', $2, $3, $4, 'Made-up association', null, $5, $6, $7, $8, $9)`,
        [
          f.id,
          teamIdOf.get(home),
          teamIdOf.get(away),
          startsAt,
          state.status,
          derived.teams.home.score,
          derived.teams.away.score,
          events.length,
          JSON.stringify(state),
        ],
      );
      for (const event of events) {
        await b.query(
          `INSERT INTO live_stats.game_events(game_id, sequence, command_id, command, accepted_at)
           VALUES ($1, $2, $3, $4, $5)`,
          [f.id, ...event],
        );
      }
      for (const [playerId, line] of Object.entries(derived.players)) {
        const p = players.find((x) => x.id === playerId)!;
        await b.query(
          `INSERT INTO live_stats.player_game_lines(game_id, player_id, team_id, name, jersey,
             appeared, points, fg1, fg2, fg3, fouls, turnovers, ms)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
          [
            f.id,
            playerId,
            ids.some((id) => id === playerId) ? teamIdOf.get(tracked) : teamIdOf.get(f.opponent),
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
    await writeDataFolder(b, backup);
  } finally {
    await b.close();
  }
}

const count = async (sql: string, params: unknown[]) =>
  (await one<{ n: number }>(pglite, sql, params)).n;

describe('the association demo page, practised on Larkvale (step 2.271)', () => {
  it('makes a school-kind league with one school’s full season and the others as placeholders', async () => {
    // 1. The league, made and not set up; the owner answers the set-up's kind: school.
    const l = await newLeague(pglite, 'larkvale-demo');
    const owner = await one<{ email: string }>(pglite, 'select email from accounts where id = $1', [
      l.ownerId,
    ]);
    const as: CommandContext = { leagueId: l.leagueId, accountId: l.ownerId, requestId: 'demo' };
    const chosen = await chooseLeagueType(
      as,
      {
        type: 'school',
        leagueVersion: 1,
        seasonId: null,
        seasonVersion: null,
        newSeason: { name: '2025-26', slug: '2025-26' },
      },
      deps,
    );
    if (!chosen.ok) throw new Error(`setup: ${JSON.stringify(chosen.error)}`);
    // The page's "Who plays?": Under-18s. Transferred players have no birth date, so this
    // is what shows them as first name and last initial (shownAsChild, name-policy.ts).
    await pglite.query(`update leagues set audience = 'youth' where id = $1`, [l.leagueId]);
    const seasonId = chosen.value.seasonId;
    const leagueRow = await one<{ league_type: string }>(
      pglite,
      'select league_type from leagues where id = $1',
      [l.leagueId],
    );
    expect(leagueRow.league_type).toBe('school');

    // 2. The structure from the file: a dry run changes nothing, then --apply makes it.
    const options = {
      pglite,
      file: structureFilePath,
      league: 'larkvale-demo',
      actorEmail: owner.email,
    };
    const dry = await loadLeagueStructure({ ...options, dryRun: true });
    if (!dry.ok) throw new Error(`dry: ${dry.problem.kind}`);
    expect(dry.report).toBeNull();
    expect(dry.schools.filter((s) => !s.there)).toHaveLength(5);
    expect(
      await count('select count(*)::int as n from teams where league_id = $1', [l.leagueId]),
    ).toBe(0);
    const applied = await loadLeagueStructure({ ...options, dryRun: false });
    if (!applied.ok) throw new Error(`apply: ${applied.problem.kind}`);
    expect(applied.report).toEqual({ madeDistricts: 2, madeSchools: 5, refused: [] });
    // Again: everything is there already, nothing is made twice.
    const again = await loadLeagueStructure({ ...options, dryRun: false });
    if (!again.ok) throw new Error(`again: ${again.problem.kind}`);
    expect(again.report).toEqual({ madeDistricts: 0, madeSchools: 0, refused: [] });
    expect(again.schools.every((s) => s.there)).toBe(true);
    const teams = (
      await pglite.query<{ id: string; name: string; division: string }>(
        `select t.id, t.name, d.name as division from teams t join divisions d on d.id = t.division_id
         where t.league_id = $1 and t.season_id = $2 and t.deleted_at is null`,
        [l.leagueId, seasonId],
      )
    ).rows;
    expect(teams.map((t) => [t.name, t.division]).sort()).toEqual(
      structure.districts.flatMap((d) => d.schools.map((s) => [s, d.name])).sort(),
    );
    const teamIdOf = new Map(teams.map((t) => [t.name, t.id]));

    // 3. The tracked school's games in the schedule, published.
    let basis: { basedOnRevision: null; version: number | null; draftId: string | null } = {
      basedOnRevision: null,
      version: null,
      draftId: null,
    };
    for (const f of fixtures) {
      const added = await addDraftGame(
        as,
        {
          seasonId,
          ...basis,
          gameId: randomUUID(),
          homeTeamId: teamIdOf.get(f.prepHome ? tracked : f.opponent)!,
          awayTeamId: teamIdOf.get(f.prepHome ? f.opponent : tracked)!,
          roundId: null,
          // 18:30 in the league's zone, the evening before the backup's UTC day.
          date: `2026-01-${String(5 + fixtures.indexOf(f) * 7).padStart(2, '0')}`,
          time: '18:30',
          venueId: null,
          court: null,
        },
        deps,
      );
      if (!added.ok) throw new Error(`draft: ${JSON.stringify(added.error)}`);
      const draft = await one<{ id: string; version: number }>(
        pglite,
        'select id, version from schedule_drafts where league_id = $1',
        [l.leagueId],
      );
      basis = { basedOnRevision: null, version: draft.version, draftId: draft.id };
    }
    const published = await publishSchedule(
      as,
      { seasonId, basedOnRevision: null, draftId: basis.draftId!, version: basis.version! },
      deps,
    );
    if (!published.ok) throw new Error(`publish: ${JSON.stringify(published.error)}`);

    // 4. The tracker's games from the made-up backup: the plan, then the run.
    // The season is left as the set-up made it, not shown to visitors: the transfer finds
    // the league's own season's games all the same (T-884, withdrawing S-257).
    const seasonRow = await one<{ status: string }>(
      pglite,
      'select status from seasons where id = $1',
      [seasonId],
    );
    expect(['active', 'completed']).not.toContain(seasonRow.status);
    await makeBackup(teamIdOf);
    const transfer = {
      pglite,
      backupFolder: backup,
      workDir: path.join(root, 'work'),
      league: 'larkvale-demo',
      season: '2025-26',
      actorEmail: owner.email,
      withOpponents: false,
    };
    const plan = await transferTrackerGames({ ...transfer, dryRun: true });
    if (!plan.ok) throw new Error(`plan: ${plan.problem.kind}`);
    const said = { data: plan.backup, timeZone: plan.timeZone, withOpponents: false };
    expect(describeTransferPlan(said, plan.plan).join('\n')).toContain(
      `${fixtures.length} games to transfer, 0 already here, 0 not transferred, 0 games with a problem.`,
    );
    expect(plan.plan.ready).toBe(true);
    const run = await transferTrackerGames({ ...transfer, dryRun: false });
    if (!run.ok) throw new Error(`run: ${run.problem.kind}`);
    expect(run.report?.stopped ?? null).toBeNull();

    // What the page says to check: the tracked school has its full season, with players
    // and box score lines; every other school is a placeholder in its district and the
    // table, with no players and no lines.
    const prep = teamIdOf.get(tracked)!;
    expect(
      await count(
        `select count(*)::int as n from games where league_id = $1 and status = 'final'
           and (home_team_id = $2 or away_team_id = $2)`,
        [l.leagueId, prep],
      ),
    ).toBe(fixtures.length);
    expect(
      await count(
        `select count(*)::int as n from roster_entries where league_id = $1 and team_id = $2`,
        [l.leagueId, prep],
      ),
    ).toBe(prepPlayers.length);
    expect(
      await count(
        `select count(*)::int as n from player_game_stats where league_id = $1 and team_id = $2`,
        [l.leagueId, prep],
      ),
    ).toBeGreaterThanOrEqual(fixtures.length * 4);
    for (const [name, id] of teamIdOf) {
      if (name === tracked) continue;
      expect(
        await count(
          `select count(*)::int as n from roster_entries where league_id = $1 and team_id = $2`,
          [l.leagueId, id],
        ),
      ).toBe(0);
      expect(
        await count(
          `select count(*)::int as n from player_game_stats where league_id = $1 and team_id = $2`,
          [l.leagueId, id],
        ),
      ).toBe(0);
    }
    expect(
      await count(
        `select count(distinct team_id)::int as n from standings_rows where league_id = $1 and season_id = $2`,
        [l.leagueId, seasonId],
      ),
    ).toBe(5);

    // Children's names (the page's hard limit and step 5's check): once the season is shown,
    // every transferred player's public name is first name and last initial, never in full.
    await pglite.query(`update seasons set status = 'active' where id = $1`, [seasonId]);
    const roster = await withTransaction(db, { leagueId: l.leagueId }, (scope) =>
      listPublicRoster(scope, prep, {
        viewer: publicViewer(l.leagueId),
        policy: defaultNamePolicy,
      }),
    );
    expect(
      roster.lines.map((line) => (line.name.shown ? line.name.text : line.name.why)).sort(),
    ).toEqual(prepPlayers.map((name) => `${name.split(' ')[0]} ${name.split(' ')[1]![0]}.`).sort());
  }, 240_000);

  it('refuses a file of the wrong shape, an account that is not the league’s, and an address', async () => {
    const bad = path.join(root, 'wrong-shape.json');
    await writeFile(bad, JSON.stringify({ districts: [{ name: 'X', teams: [] }] }));
    const base = { pglite, league: 'larkvale-demo', dryRun: true };
    const wrong = await loadLeagueStructure({ ...base, file: bad, actorEmail: 'x@example.test' });
    expect(wrong).toMatchObject({ ok: false, problem: { kind: 'file-wrong-shape' } });
    const twice = path.join(root, 'twice.json');
    await writeFile(
      twice,
      JSON.stringify({ districts: [{ name: 'A', schools: ['Same school', 'same school'] }] }),
    );
    expect(
      await loadLeagueStructure({ ...base, file: twice, actorEmail: 'x@example.test' }),
    ).toEqual({ ok: false, problem: { kind: 'file-names-twice', name: 'same school' } });
    await pglite.query(`insert into accounts (email, display_name) values ($1, 'Not theirs')`, [
      'not-theirs@example.test',
    ]);
    expect(
      await loadLeagueStructure({
        ...base,
        file: structureFilePath,
        actorEmail: 'not-theirs@example.test',
      }),
    ).toEqual({ ok: false, problem: { kind: 'not-allowed' } });
    const { loadLeagueStructureInFolder } = await import('./index.ts');
    expect(
      await loadLeagueStructureInFolder('postgres://example.test/made-up', {
        file: structureFilePath,
        league: 'larkvale-demo',
        actorEmail: 'x@example.test',
        dryRun: true,
      }),
    ).toEqual({ ok: false, problem: { kind: 'address-not-allowed' } });
  });
});
