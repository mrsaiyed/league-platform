// Step 2.80 against the made-up database (T-201): the made-up export is transferred (step
// 2.79's sample) and the platform's standings and player totals are checked against it. The
// only difference is the one the transfer itself lists as not placed; a planted change of one
// player's points, and of one team's result, is named with both numbers.
import type { PGlite } from '@electric-sql/pglite';
import { describeSourceTotalsCheck } from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sampleExport } from './source-transfer-sample.test-helper.ts';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { transferSourceExport } from './source-transfer.ts';
import { checkSourceTotals } from './source-totals.ts';

let pglite: PGlite;
let slug: string;
let leagueId: string;
const clock = { now: () => Date.UTC(2026, 10, 29, 12, 0, 0) };

beforeAll(async () => {
  pglite = await freshSchema();
  const league = await newLeague(pglite);
  leagueId = league.leagueId;
  await newSeason(pglite, leagueId, league.defaultProgramId, { slug: 'first', isCurrent: true });
  ({ slug } = await one<{ slug: string }>(pglite, 'select slug from leagues where id = $1', [
    leagueId,
  ]));
  const { email } = await one<{ email: string }>(
    pglite,
    'select email from accounts where id = $1',
    [league.ownerId],
  );
  const outcome = await transferSourceExport({
    pglite,
    league: slug,
    actorEmail: email,
    data: sampleExport(),
    dryRun: false,
    clock,
  });
  if (!outcome.ok || outcome.done.refused.length > 0) throw new Error('the transfer did not land');
});
afterAll(async () => {
  await pglite.close();
});

const check = async () => {
  const outcome = await checkSourceTotals({ pglite, league: slug, data: sampleExport() });
  if (!outcome.ok) throw new Error(outcome.problem);
  return outcome.check;
};
const rows = (table: string) =>
  one<{ n: number }>(pglite, `select count(*)::int as n from ${table} where league_id = $1`, [
    leagueId,
  ]);

describe('checkSourceTotals', () => {
  it('after the transfer only what the transfer could not place differs, and it is said so', async () => {
    const before = [await rows('standings_rows'), await rows('season_player_totals')];
    const result = await check();
    expect(result.teamsChecked).toBe(4);
    expect(result.differences.map((d) => [d.name, d.stage, d.what, d.source, d.platform])).toEqual([
      ['Zed', 'all', 'row', 1, null],
      ['Zed', 'regular', 'row', 1, null],
    ]);
    expect(result.differences.map((d) => d.explainedBy.map((n) => n.kind))).toEqual([
      ['name-not-split'],
      ['name-not-split'],
    ]);
    expect(result.agrees).toBe(true);
    expect([await rows('standings_rows'), await rows('season_player_totals')]).toEqual(before);
  });

  it('names a player and both numbers when one player’s points differ', async () => {
    await pglite.query(
      `update season_player_totals t set stats = jsonb_set(t.stats, '{stats,points,total}', '99')
       from people p where p.id = t.person_id and p.first_name = 'Bo' and t.league_id = $1`,
      [leagueId],
    );
    const result = await check();
    expect(result.agrees).toBe(false);
    const lines = describeSourceTotalsCheck(result).join('\n');
    expect(lines).toContain(
      'Player Bo Reed (Fall 2025), points: the export gives 8, the platform has 99.',
    );
    expect(lines).toContain(
      'Player Bo Reed (Spring 2026), points: the export gives 12, the platform has 99.',
    );
  });

  it('names a team and both numbers when a team’s result differs', async () => {
    await pglite.query(
      `update standings_rows set wins = 0, losses = 1
       where league_id = $1 and team_id = (select id from teams where league_id = $1 and name = 'Made-up Comets Two')`,
      [leagueId],
    );
    const lines = describeSourceTotalsCheck(await check()).join('\n');
    expect(lines).toContain(
      'Team Made-up Comets Two (Spring 2026), wins: the export gives 1, the platform has 0.',
    );
    expect(lines).toContain(
      'Team Made-up Comets Two (Spring 2026), losses: the export gives 0, the platform has 1.',
    );
  });

  it('says there is no such league', async () => {
    expect(
      await checkSourceTotals({ pglite, league: 'nowhere-at-all', data: sampleExport() }),
    ).toEqual({
      ok: false,
      problem: 'league-not-found',
    });
  });
});
