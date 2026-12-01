// Step 2.275's Done test, part 2 (the third practice run, list A): a season whose own games
// in the source hold minutes names them, so its box score and statistics page show them; a
// season whose games hold none, current or finished, names none, so neither page shows a
// minutes column (S-244, T-841).
// Both pages draw their columns from the one list statisticsKept gives (L7, step 2.273).
import type { PGlite } from '@electric-sql/pglite';
import { readSeasonRules, statisticsKept, type SourceData } from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ids, sampleExport } from './source-transfer-sample.test-helper.ts';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { checkSourceTotals } from './source-totals.ts';
import { transferSourceExport } from './source-transfer.ts';

let pglite: PGlite;
const clock = { now: () => Date.UTC(2026, 11, 1, 12, 0, 0) };

beforeAll(async () => {
  pglite = await freshSchema();
});
afterAll(async () => {
  await pglite.close();
});

/** A draft league whose current season keeps points and fouls only. */
async function draftLeague() {
  const league = await newLeague(pglite);
  const firstId = await newSeason(pglite, league.leagueId, league.defaultProgramId, {
    slug: 'first',
    isCurrent: true,
  });
  const rules = { ...readSeasonRules(null).rules, statistics: 'points-fouls' };
  await pglite.query('update seasons set rules = $2 where league_id = $1 and id = $3', [
    league.leagueId,
    JSON.stringify(rules),
    firstId,
  ]);
  const own = await one<{ slug: string; email: string }>(
    pglite,
    'select l.slug, a.email from leagues l, accounts a where l.id = $1 and a.id = $2',
    [league.leagueId, league.ownerId],
  );
  return { leagueId: league.leagueId, slug: own.slug, email: own.email };
}

/** The columns the season's box score and statistics page both draw from. */
async function columnsOf(leagueId: string, name: string) {
  const row = await one<{ stat_keys: string[]; rules: unknown }>(
    pglite,
    'select stat_keys, rules from seasons where league_id = $1 and name = $2',
    [leagueId, name],
  );
  return statisticsKept(row.stat_keys, row.rules);
}

async function transfer(data: SourceData) {
  const league = await draftLeague();
  const outcome = await transferSourceExport({
    pglite,
    league: league.slug,
    actorEmail: league.email,
    data,
    dryRun: false,
    clock,
  });
  if (!outcome.ok) throw new Error(outcome.problem);
  expect(outcome.done.refused).toEqual([]);
  return league;
}

describe('minutes on a transferred season (step 2.275, S-244, T-841)', () => {
  /** The sample with the fall marked current, so the spring is a finished season. */
  const finished = (data: SourceData): SourceData => ({
    ...data,
    seasons: data.seasons.map((s) => ({ ...s, isCurrent: s.id !== ids.s2 })),
  });

  it('a finished season whose source holds minutes shows them; one whose source holds none shows none', async () => {
    // The sample: the fall's games hold minutes, the spring's (later) games hold none.
    const league = await transfer(finished(sampleExport()));
    expect(await columnsOf(league.leagueId, 'Fall 2025')).toContain('minutes');
    expect(await columnsOf(league.leagueId, 'Spring 2026')).not.toContain('minutes');
    // The spring keeps the 2-pointers its games do hold.
    expect(await columnsOf(league.leagueId, 'Spring 2026')).toContain('fg2');
  });

  it('the current season whose games hold no minutes shows no Minutes column (S-244, fix 2)', async () => {
    // The sample's spring is the source's current season: its played games hold no minutes.
    const league = await transfer(sampleExport());
    expect(await columnsOf(league.leagueId, 'Spring 2026')).not.toContain('minutes');
    expect(await columnsOf(league.leagueId, 'Spring 2026')).toContain('fg2');
    expect(await columnsOf(league.leagueId, 'Fall 2025')).toContain('minutes');
  });

  it('a counted statistic recorded as 0 is kept; minutes of 0 are not (S-244)', async () => {
    const data = finished(sampleExport());
    const twos = data.statDefinitions.find((d) => d.slug === '2s_made')?.id ?? '';
    const minutes = data.statDefinitions.find((d) => d.slug === 'minutes')?.id ?? '';
    const spring = data.gameStats.find((s) => s.gameId === ids.g3);
    if (spring === undefined) throw new Error('the sample has no spring line');
    // The spring's 2-pointers all recorded as 0, and one minutes row of 0.
    const gameStats = [
      ...data.gameStats.map((s) =>
        s.gameId === ids.g3 && s.statDefinitionId === twos ? { ...s, value: 0 } : s,
      ),
      { ...spring, statDefinitionId: minutes, value: 0 },
    ];
    const league = await transfer({ ...data, gameStats });
    expect(await columnsOf(league.leagueId, 'Spring 2026')).toContain('fg2');
    expect(await columnsOf(league.leagueId, 'Spring 2026')).not.toContain('minutes');
  });

  it('the totals check and a second run report no column an earlier season shows (fix 1, H1)', async () => {
    // The fall (finished) keeps the 2-pointers its games hold; the admin then takes them
    // off the running spring, the league's current season.
    const data = sampleExport();
    const league = await transfer(data);
    expect(await columnsOf(league.leagueId, 'Fall 2025')).toContain('fg2');
    await pglite.query(
      `update seasons set stat_keys = '{points,fg3,fg1,fouls}' where league_id = $1 and name = $2`,
      [league.leagueId, 'Spring 2026'],
    );
    expect(await columnsOf(league.leagueId, 'Spring 2026')).not.toContain('fg2');
    const notShown = (plan: { readonly notPlaced: readonly { readonly kind: string }[] }) =>
      plan.notPlaced.filter((n) => n.kind === 'statistic-not-shown');
    const totals = await checkSourceTotals({ pglite, league: league.slug, data });
    if (!totals.ok) throw new Error(totals.problem);
    expect(notShown(totals.plan)).toEqual([]);
    const again = await transferSourceExport({
      pglite,
      league: league.slug,
      actorEmail: league.email,
      data,
      dryRun: true,
      clock,
    });
    if (!again.ok) throw new Error(again.problem);
    expect(notShown(again.plan)).toEqual([]);
  });
});
