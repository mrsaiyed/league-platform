// Step 2.302 part b against the made-up database (T-201): the made-up export with its first
// season's week 3 marked playoffs (`playoffs_by_week`) is transferred. That week's round is
// marked "Playoffs", its game is the playoff stage, the standings count the regular season
// only, and the totals check finds regular, playoffs and all each equal to the export's own
// numbers (rule 17: playoff records are checked against the export's numbers).
import type { PGlite } from '@electric-sql/pglite';
import { describeSourceTotalsCheck } from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sampleExportWithPlayoffs } from './source-transfer-sample.test-helper.ts';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { transferSourceExport } from './source-transfer.ts';
import { checkSourceTotals } from './source-totals.ts';

let pglite: PGlite;
let slug: string;
let email: string;
let leagueId: string;
const clock = { now: () => Date.UTC(2026, 10, 29, 12, 0, 0) };
const transfer = async () => {
  const outcome = await transferSourceExport({
    pglite,
    league: slug,
    actorEmail: email,
    data: sampleExportWithPlayoffs(),
    dryRun: false,
    clock,
  });
  if (!outcome.ok || outcome.done.refused.length > 0) throw new Error('the transfer did not land');
};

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
  await transfer();
});
afterAll(async () => {
  await pglite.close();
});

/** Each game's round and stage, as "Fall 2025 Week 3: playoff". */
const stages = async () =>
  (
    await pglite.query<{ line: string }>(
      `select s.name || ' ' || r.label || ': ' || st.type as line
       from games g join seasons s on s.id = g.season_id
       join rounds r on r.id = g.round_id join stages st on st.id = g.stage_id
       where g.league_id = $1 order by 1`,
      [leagueId],
    )
  ).rows.map((r) => r.line);

/** One person's points in a season, from the stored totals ("All"). */
const storedPoints = async (firstName: string, season: string) =>
  (
    await one<{ points: number }>(
      pglite,
      `select (t.stats -> 'stats' -> 'points' ->> 'total')::int as points
       from season_player_totals t join people p on p.id = t.person_id
       join seasons s on s.id = t.season_id
       where t.league_id = $1 and p.first_name = $2 and s.name = $3`,
      [leagueId, firstName, season],
    )
  ).points;

/** One person's points in a season's stage, from the decided games' lines. */
const stagePoints = async (firstName: string, season: string, stage: string) =>
  (
    await one<{ points: number }>(
      pglite,
      `select coalesce(sum((l.stats ->> 'points')::int), 0)::int as points
       from player_game_stats l join people p on p.id = l.person_id
       join games g on g.id = l.game_id join seasons s on s.id = g.season_id
       join stages st on st.id = g.stage_id
       where l.league_id = $1 and p.first_name = $2 and s.name = $3 and st.type = $4`,
      [leagueId, firstName, season, stage],
    )
  ).points;

describe('the transfer brings the old site’s playoff weeks (step 2.302 part b)', () => {
  it('marks the marked week’s round Playoffs and moves its game to the playoff stage', async () => {
    expect(await stages()).toEqual([
      'Fall 2025 Week 1: regular',
      'Fall 2025 Week 2: regular',
      'Fall 2025 Week 3: playoff',
      'Spring 2026 Week 1: regular',
      'Spring 2026 Week 1: regular',
    ]);
  });

  it('counts the regular season only in the standings', async () => {
    const comets = await one<{ games_played: number; points_for: number }>(
      pglite,
      `select games_played, points_for from standings_rows sr join teams t on t.id = sr.team_id
       where sr.league_id = $1 and t.name = 'Made-up Comets'`,
      [leagueId],
    );
    // Week 1 (10 points) and week 2's forfeit; week 3's 15 points are the playoffs'.
    expect(comets).toEqual({ games_played: 2, points_for: 10 });
  });

  it('regular season and playoffs add up to all, each the export’s own numbers', async () => {
    // The export: Bo Reed scored 8 in week 1 and 11 in the playoff week 3.
    expect(await stagePoints('Bo', 'Fall 2025', 'regular')).toBe(8);
    expect(await stagePoints('Bo', 'Fall 2025', 'playoff')).toBe(11);
    expect(await storedPoints('Bo', 'Fall 2025')).toBe(19);
    const outcome = await checkSourceTotals({
      pglite,
      league: slug,
      data: sampleExportWithPlayoffs(),
    });
    if (!outcome.ok) throw new Error(outcome.problem);
    // Only what the transfer itself lists as not placed differs, in each of the three.
    expect(
      outcome.check.differences.map((d) => [d.name, d.stage, d.what, d.explainedBy.length > 0]),
    ).toEqual([
      ['Zed', 'all', 'row', true],
      ['Zed', 'regular', 'row', true],
    ]);
    expect(outcome.check.agrees).toBe(true);
  });

  it('names the stage when a playoff number differs', async () => {
    await pglite.query(
      `update player_game_stats l set stats = jsonb_set(l.stats, '{points}', '1')
       from people p where p.id = l.person_id and p.first_name = 'Bo' and l.league_id = $1
         and l.game_id in (select g.id from games g join stages st on st.id = g.stage_id
                           where g.league_id = $1 and st.type = 'playoff')`,
      [leagueId],
    );
    const outcome = await checkSourceTotals({
      pglite,
      league: slug,
      data: sampleExportWithPlayoffs(),
    });
    if (!outcome.ok) throw new Error(outcome.problem);
    expect(outcome.check.agrees).toBe(false);
    expect(describeSourceTotalsCheck(outcome.check).join('\n')).toContain(
      'Player Bo Reed (Fall 2025, playoffs), points: the export gives 11, the platform has 1.',
    );
    await pglite.query(
      `update player_game_stats l set stats = jsonb_set(l.stats, '{points}', '11')
       from people p where p.id = l.person_id and p.first_name = 'Bo' and l.league_id = $1
         and l.stats ->> 'points' = '1'`,
      [leagueId],
    );
  });

  it('a second run marks nothing again', async () => {
    const marks = () =>
      one<{ n: number }>(
        pglite,
        `select count(*)::int as n from activity_log
         where league_id = $1 and action = 'standings.mark_playoff_round'`,
        [leagueId],
      );
    expect(await marks()).toEqual({ n: 1 });
    await transfer();
    expect(await marks()).toEqual({ n: 1 });
    expect(await stages()).toContain('Fall 2025 Week 3: playoff');
  });
});
