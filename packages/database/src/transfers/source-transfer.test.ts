// Step 2.79 against the made-up database (T-201): a made-up export of two seasons lands in
// an unpublished league through the product's commands; a dry run and a second run change
// nothing; the league stays invisible to a signed-out reader; the standings and players'
// totals after it are the export's own.
import type { PGlite } from '@electric-sql/pglite';
import { seasonRulesPreset } from '@srleagues/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ids, sampleExport, sampleTotals } from './source-transfer-sample.test-helper.ts';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { transferSourceExport } from './source-transfer.ts';

let pglite: PGlite;
let slug: string;
let leagueId: string;
let email: string;
let otherLeagueId: string;
let otherBefore: Record<string, number>;
const clock = { now: () => Date.UTC(2026, 10, 29, 12, 0, 0) };

beforeAll(async () => {
  pglite = await freshSchema();
  const league = await newLeague(pglite);
  leagueId = league.leagueId;
  await newSeason(pglite, leagueId, league.defaultProgramId, { slug: 'first', isCurrent: true });
  ({ slug } = await one<{ slug: string }>(pglite, 'select slug from leagues where id = $1', [
    leagueId,
  ]));
  ({ email } = await one<{ email: string }>(pglite, 'select email from accounts where id = $1', [
    league.ownerId,
  ]));
  const other = await newLeague(pglite);
  otherLeagueId = other.leagueId;
  await newSeason(pglite, otherLeagueId, other.defaultProgramId, {
    slug: 'first',
    isCurrent: true,
  });
  otherBefore = await counts(otherLeagueId);
});
afterAll(async () => {
  await pglite.close();
});

const tables = [
  'seasons',
  'divisions',
  'teams',
  'people',
  'roster_entries',
  'games',
  'player_game_stats',
  'activity_log',
];
async function counts(league: string = leagueId) {
  const out: Record<string, number> = {};
  for (const table of tables) {
    out[table] = (
      await one<{ n: number }>(
        pglite,
        `select count(*)::int as n from ${table} where league_id = $1`,
        [league],
      )
    ).n;
  }
  return out;
}
const run = (dryRun: boolean) =>
  transferSourceExport({
    pglite,
    league: slug,
    actorEmail: email,
    data: sampleExport(),
    dryRun,
    clock,
  });
const teamId = async (name: string, seasonSlug: string) =>
  await one<{ id: string; lineage_id: string; division: string | null }>(
    pglite,
    `select t.id, t.lineage_id, d.name as division from teams t
       join seasons s on s.id = t.season_id left join divisions d on d.id = t.division_id
       where t.league_id = $1 and t.name = $2 and s.slug = $3`,
    [leagueId, name, seasonSlug],
  );

const setUp = async () =>
  await one(pglite, 'select set_up_at is not null as set_up from leagues where id = $1', [
    leagueId,
  ]);

describe('transferSourceExport', () => {
  it('a dry run changes nothing and says what it would make', async () => {
    const before = await counts();
    const outcome = await run(true);
    if (!outcome.ok) throw new Error(outcome.problem);
    expect(outcome.done.made).toEqual({
      seasons: 2,
      divisions: 4,
      teams: 4,
      people: 4,
      rosterPlaces: 6,
      games: 4,
      results: 3,
      awards: 5,
      sponsors: 3,
      plays: 0,
    });
    expect(await counts()).toEqual(before);
    expect(await setUp()).toEqual({ set_up: false });
  });

  it('lands the two seasons in the unpublished league', async () => {
    const outcome = await run(false);
    if (!outcome.ok) throw new Error(outcome.problem);
    expect(outcome.done.refused).toEqual([]);
    expect(outcome.done.made).toMatchObject({
      seasons: 2,
      teams: 4,
      people: 4,
      rosterPlaces: 6,
      games: 4,
      results: 3,
      awards: 5,
      sponsors: 3,
      plays: 0,
    });
    const seasons = await pglite.query<{ slug: string; status: string; is_current: boolean }>(
      'select slug, status, is_current from seasons where league_id = $1 order by slug',
      [leagueId],
    );
    // Each season it brought is opened and running (S-226), none finished: the export's
    // current one also the league's current season. The league's own empty season is left
    // hidden, and stops being the current one.
    expect(seasons.rows).toEqual([
      { slug: 'fall2025', status: 'active', is_current: false },
      { slug: 'first', status: 'draft', is_current: false },
      { slug: 'spring2026', status: 'active', is_current: true },
    ]);
    expect(outcome.done.seasonsShown).toEqual(['Fall 2025', 'Spring 2026']);
    expect(outcome.done.seasonsLeftRunning).toEqual(['Fall 2025']);
    const a = await teamId('Made-up Comets', 'fall2025');
    const a2 = await teamId('Made-up Comets Two', 'spring2026');
    expect(a2.lineage_id).toBe(a.lineage_id);
    expect(a2.division).toBe('North');
    const captain = await one<{ role: string }>(
      pglite,
      `select r.role from roster_entries r join people p on p.id = r.person_id
       where r.league_id = $1 and r.team_id = $2 and p.first_name = 'Ada'`,
      [leagueId, a.id],
    );
    expect(captain.role).toBe('captain');
    // Ada of both seasons is one person; the other Ada Lane is another.
    const adas = await pglite.query<{ id: string }>(
      `select id from people where league_id = $1 and first_name = 'Ada' and last_name = 'Lane'`,
      [leagueId],
    );
    expect(adas.rows).toHaveLength(2);
    const league = await one<{ status: string }>(
      pglite,
      'select status from leagues where id = $1',
      [leagueId],
    );
    expect(league.status).toBe('draft');
    // A league the transfer filled is never offered the set-up (fix 3, H2).
    expect(await setUp()).toEqual({ set_up: true });
  });

  it('standings and player totals equal the export', async () => {
    for (const [sourceTeam, [wins, losses]] of Object.entries(sampleTotals.records)) {
      const team = sampleExport().teams.find((t) => t.id === sourceTeam)!;
      const season = team.seasonId === ids.s1 ? 'fall2025' : 'spring2026';
      const { id } = await teamId(team.name, season);
      const row = await one<{ wins: number; losses: number }>(
        pglite,
        'select wins, losses from standings_rows where league_id = $1 and team_id = $2',
        [leagueId, id],
      );
      expect([row.wins, row.losses], team.name).toEqual([wins, losses]);
    }
    const totals = await pglite.query<{
      slug: string;
      first_name: string;
      jersey: string | null;
      points: number;
      games_played: number;
    }>(
      `select s.slug, p.first_name, (t.stats -> 'stats' -> 'points' ->> 'total')::int as points, t.games_played
       from season_player_totals t join seasons s on s.id = t.season_id join people p on p.id = t.person_id
       where t.league_id = $1 order by s.slug, points`,
      [leagueId],
    );
    expect(totals.rows.map((r) => [r.slug, r.points, r.games_played])).toEqual(
      [...sampleTotals.points]
        .map((p) => [p.season === ids.s1 ? 'fall2025' : 'spring2026', p.points, p.games] as const)
        .sort((x, y) => x[0].localeCompare(y[0]) || x[1] - y[1])
        .map((x) => [...x]),
    );
  });

  it('a second run changes nothing', async () => {
    const before = await counts();
    const outcome = await run(false);
    if (!outcome.ok) throw new Error(outcome.problem);
    expect(outcome.done.made).toEqual({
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
    expect(outcome.done.refused).toEqual([]);
    expect(await counts()).toEqual(before);
  });

  it('the league stays unpublished, so the league gate hides it from a signed-out reader', async () => {
    // Its seasons are opened (S-226), so what keeps the history from visitors until the
    // admin publishes is the league's own state: a draft league is hidden by the league
    // gate (step 2.223, apps/web league-gate-hidden.test.ts). Published, it shows
    // (source-transfer-shows.test.ts).
    const league = await one<{ status: string }>(
      pglite,
      'select status from leagues where id = $1',
      [leagueId],
    );
    expect(league.status).toBe('draft');
  });

  it('goes only into an unpublished league', async () => {
    await pglite.query(`update leagues set status = 'live' where id = $1`, [leagueId]);
    try {
      expect(await run(true)).toEqual({ ok: false, problem: 'league-published' });
    } finally {
      await pglite.query(`update leagues set status = 'draft' where id = $1`, [leagueId]);
    }
  });
});

describe('transferSourceExport and a second league', () => {
  it('leaves every row of another league as it was (T-65)', async () => {
    await run(false);
    expect(await counts(otherLeagueId)).toEqual(otherBefore);
  });
});

describe('transferSourceExport and the roster rules', () => {
  it('brings every roster place in as it was, past the largest size and the lock date (T-744)', async () => {
    const league = await newLeague(pglite);
    await newSeason(pglite, league.leagueId, league.defaultProgramId, {
      slug: 'first',
      isCurrent: true,
    });
    const own = await one<{ slug: string; email: string }>(
      pglite,
      `select l.slug, a.email from leagues l, accounts a where l.id = $1 and a.id = $2`,
      [league.leagueId, league.ownerId],
    );
    const transfer = () =>
      transferSourceExport({
        pglite,
        league: own.slug,
        actorEmail: own.email,
        data: sampleExport(),
        dryRun: false,
        clock,
      });
    const first = await transfer();
    if (!first.ok) throw new Error(first.problem);
    // A run cut off before the rosters, into seasons that now hold one at most on a team
    // and have been locked since long ago: the rerun puts every place back all the same.
    await pglite.query('delete from roster_entries where league_id = $1', [league.leagueId]);
    const preset = seasonRulesPreset('high-school');
    const rules = { ...preset, rosters: { ...preset.rosters, maxSize: 1, locksOn: '2020-01-01' } };
    await pglite.query(`update seasons set rules = $2 where league_id = $1 and slug <> 'first'`, [
      league.leagueId,
      JSON.stringify(rules),
    ]);
    const again = await transfer();
    if (!again.ok) throw new Error(again.problem);
    expect(again.done.refused).toEqual([]);
    expect(again.done.made.rosterPlaces).toBe(6);
    const places = await one<{ n: number; fullest: number }>(
      pglite,
      `select count(*)::int as n, max(c)::int as fullest from (
         select team_id, count(*) as c from roster_entries where league_id = $1 group by team_id
       ) t`,
      [league.leagueId],
    );
    expect(places.fullest).toBeGreaterThan(1);
  });
});
